import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  NONPROFIT_PRESETS,
  calculateAsc958Rollforward,
  calculateFilingTierAndDeadlines,
  calculateFunctionalExpenses,
  calculateScheduleAPublicSupport,
  calculateUbitSiloing,
  formatCurrencyCents,
  formatExactCurrencyCents,
  formatPercent,
  getPresetById,
  normalizeWorkspaceInput,
  runFullAnalysis,
} from "../src/engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(REPO_ROOT, "bin", "cli.mjs");

const defaultPreset = getPresetById("youth-501c3-default");
const ezPreset = getPresetById("small-990ez-charity");
const tippingPreset = getPresetById("major-donor-tipping-alert");
const museumPreset = getPresetById("museum-ubit-509a2");

function runCli(args, expectError = false) {
  try {
    const stdout = execFileSync(process.execPath, [CLI_PATH, ...args], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout, stderr: "" };
  } catch (err) {
    if (!expectError) {
      throw err;
    }
    return {
      status: err.status ?? 1,
      stdout: String(err.stdout || ""),
      stderr: String(err.stderr || ""),
    };
  }
}

describe("1. IRS Form 990 / 990-EZ / 990-N Filing Tier, Form 8868 Deadlines & IRC §6652(c) Penalties", () => {
  it("1. classifies <= $50K 3-year average receipts (and < $200K receipts / < $500K assets) as Form 990-N with $0 daily penalty", () => {
    const profile = {
      ...ezPreset.profile,
      prior3YrAvgGrossReceiptsCents: 48_000_00,
      currentGrossReceiptsCents: 49_500_00,
      totalAssetsEndOfYearCents: 35_000_00,
      daysLateFiled: 30,
    };
    const res = calculateFilingTierAndDeadlines(profile);
    assert.equal(res.tier, "990-N");
    assert.equal(res.dailyPenaltyCents, 0);
    assert.equal(res.maxPenaltyCapCents, 0);
    assert.equal(res.estimatedLatePenaltyCents, 0);
  });

  it("2. classifies < $200K receipts AND < $500K assets (3-yr avg > $50K) as Form 990-EZ with $20/day penalty", () => {
    const res = calculateFilingTierAndDeadlines(ezPreset.profile);
    assert.equal(res.tier, "990-EZ");
    assert.equal(res.isLargeOrgPenaltyTier, false);
    assert.equal(res.dailyPenaltyCents, 2_000);
  });

  it("3. mandates Full Form 990 when year-end assets >= $500K even if gross receipts < $200K", () => {
    const profile = {
      ...ezPreset.profile,
      prior3YrAvgGrossReceiptsCents: 42_000_00,
      currentGrossReceiptsCents: 110_000_00,
      totalAssetsEndOfYearCents: 525_000_00,
    };
    const res = calculateFilingTierAndDeadlines(profile);
    assert.equal(res.tier, "990");
    assert.ok(res.reason.includes("$500,000"));
  });

  it("4. mandates Full Form 990 when gross receipts >= $200K and detects > $1.2M large-org penalty tier ($120/day)", () => {
    const res = calculateFilingTierAndDeadlines(defaultPreset.profile);
    assert.equal(res.tier, "990");
    assert.equal(res.isLargeOrgPenaltyTier, true);
    assert.equal(res.dailyPenaltyCents, 12_000);
  });

  it("5. computes May 15 original and November 15 Form 8868 extended deadlines for Dec 31 calendar-year nonprofits", () => {
    const res = calculateFilingTierAndDeadlines(defaultPreset.profile);
    assert.equal(res.fiscalYearEndLabel, "December 31, 2025");
    assert.equal(res.originalDueDateLabel, "May 15, 2026");
    assert.equal(res.extendedDueDateLabel, "November 15, 2026");
  });

  it("6. computes November 15 original and May 15 Form 8868 extended deadlines for June 30 fiscal-year nonprofits", () => {
    const res = calculateFilingTierAndDeadlines(ezPreset.profile);
    assert.equal(res.fiscalYearEndLabel, "June 30, 2025");
    assert.equal(res.originalDueDateLabel, "November 15, 2025");
    assert.equal(res.extendedDueDateLabel, "May 15, 2026");
  });

  it("7. handles February 29 leap-year fiscal year end accurately", () => {
    const res = calculateFilingTierAndDeadlines({
      ...ezPreset.profile,
      taxYear: 2024,
      fiscalYearEndMonth: 2,
    });
    assert.equal(res.fiscalYearEndLabel, "February 29, 2024");
    assert.equal(res.originalDueDateLabel, "July 15, 2024");
    assert.equal(res.extendedDueDateLabel, "January 15, 2025");
  });

  it("8. caps small-org $20/day late penalty at lesser of $12,000 or 5% of gross receipts", () => {
    const profile = {
      ...ezPreset.profile,
      currentGrossReceiptsCents: 100_000_00, // 5% = $5,000 cap
      daysLateFiled: 400, // 400 * $20 = $8,000 -> capped at $5,000
    };
    const res = calculateFilingTierAndDeadlines(profile);
    assert.equal(res.maxPenaltyCapCents, 500_000);
    assert.equal(res.estimatedLatePenaltyCents, 500_000);
  });

  it("9. caps large-org (> $1.2M) $120/day late penalty at $60,000 and includes IRC §6033(j) warning", () => {
    const profile = {
      ...defaultPreset.profile,
      daysLateFiled: 600, // 600 * $120 = $72,000 -> capped at $60,000
    };
    const res = calculateFilingTierAndDeadlines(profile);
    assert.equal(res.dailyPenaltyCents, 12_000);
    assert.equal(res.maxPenaltyCapCents, 6_000_000);
    assert.equal(res.estimatedLatePenaltyCents, 6_000_000);
    assert.ok(res.autoRevocationWarning.includes("§6033(j)"));
  });
});

describe("2. Form 990 Part IX Functional Expense Allocation & Watchdog Ratios", () => {
  it("10. achieves exact $0.00 tie-out and 81.4% Program Ratio on default $1.45M youth preset", () => {
    const res = calculateFunctionalExpenses(
      defaultPreset.expenses,
      defaultPreset.profile
    );
    assert.equal(res.totalExpensesCents, 145_000_000);
    assert.equal(res.tieOutVarianceCents, 0);
    assert.equal(
      res.totalProgramCents + res.totalMgCents + res.totalFundraisingCents,
      res.totalExpensesCents
    );
    assert.equal(Number(res.programRatioPct.toFixed(1)), 81.4);
    assert.equal(res.charityNavigatorGrade, "STRONG");
    assert.equal(res.hasAnyWeightMismatch, false);
  });

  it("11. maintains exact $0.00 penny tie-out on irrational 33.33% / 33.33% / 33.34% splits and odd cents", () => {
    const oddLines = [
      {
        id: "odd-1",
        partIXLine: "Line 16",
        label: "Odd-cent rent",
        totalCents: 100_001,
        allocationBasis: "sqft",
        programPct: 33.33,
        mgPct: 33.33,
        fundraisingPct: 33.34,
      },
      {
        id: "odd-2",
        partIXLine: "Line 14",
        label: "Odd-cent IT",
        totalCents: 77_777,
        allocationBasis: "fte",
        programPct: 70,
        mgPct: 15,
        fundraisingPct: 15,
      },
      {
        id: "odd-3",
        partIXLine: "Line 11",
        label: "Equal 3-way split on 100 cents",
        totalCents: 100,
        allocationBasis: "custom",
        programPct: 33.3333,
        mgPct: 33.3333,
        fundraisingPct: 33.3334,
      },
    ];
    const res = calculateFunctionalExpenses(oddLines, defaultPreset.profile);
    assert.equal(res.tieOutVarianceCents, 0);
    for (const line of res.lines) {
      assert.equal(line.lineTieOutVarianceCents, 0);
      assert.equal(
        line.programCents + line.mgCents + line.fundraisingCents,
        line.totalCents
      );
    }
  });

  it("12. flags weight mismatch when percentages do not sum to 100% while still tying out to $0.00", () => {
    const badLines = [
      {
        id: "bad-1",
        partIXLine: "Line 11",
        label: "Unbalanced row",
        totalCents: 50_000_00,
        allocationBasis: "custom",
        programPct: 50,
        mgPct: 20,
        fundraisingPct: 10, // Sums to 80%
      },
    ];
    const res = calculateFunctionalExpenses(badLines, defaultPreset.profile);
    assert.equal(res.hasAnyWeightMismatch, true);
    assert.equal(res.tieOutVarianceCents, 0);
    assert.equal(res.lines[0].programCents, 31_250_00);
    assert.equal(res.lines[0].mgCents, 12_500_00);
    assert.equal(res.lines[0].fundraisingCents, 6_250_00);
  });

  it("13. classifies Charity Navigator WATCH (65%-74.9%) and BELOW_BENCHMARK (<65%) grades accurately", () => {
    const watchRes = calculateFunctionalExpenses(
      [
        {
          id: "w-1",
          partIXLine: "Line 5",
          label: "Watch-tier payroll",
          totalCents: 100_000_00,
          allocationBasis: "fte",
          programPct: 70,
          mgPct: 20,
          fundraisingPct: 10,
        },
      ],
      defaultPreset.profile
    );
    assert.equal(watchRes.charityNavigatorGrade, "WATCH");

    const lowRes = calculateFunctionalExpenses(
      [
        {
          id: "l-1",
          partIXLine: "Line 5",
          label: "Below-benchmark payroll",
          totalCents: 100_000_00,
          allocationBasis: "fte",
          programPct: 58,
          mgPct: 22,
          fundraisingPct: 20,
        },
      ],
      defaultPreset.profile
    );
    assert.equal(lowRes.charityNavigatorGrade, "BELOW_BENCHMARK");
  });

  it("14. computes Cost to Raise $1 and Working Capital Reserve Months accurately", () => {
    const res = calculateFunctionalExpenses(
      defaultPreset.expenses,
      defaultPreset.profile
    );
    assert.ok(res.costToRaiseOneDollar > 0.05 && res.costToRaiseOneDollar < 0.2);
    assert.equal(res.fundraisingEfficiencyGrade, "EXCELLENT");
    assert.ok(res.workingCapitalReserveMonths > 4.0);
    assert.equal(res.reserveGrade, "ADEQUATE");
  });

  it("15. handles zero expenses and zero contributed revenue cleanly without NaN", () => {
    const res = calculateFunctionalExpenses([], {
      ...defaultPreset.profile,
      totalContributedRevenueCents: 0,
      unrestrictedLiquidAssetsCents: 0,
    });
    assert.equal(res.totalExpensesCents, 0);
    assert.equal(res.tieOutVarianceCents, 0);
    assert.equal(res.programRatioPct, 0);
    assert.equal(res.costToRaiseOneDollar, 0);
    assert.equal(res.workingCapitalReserveMonths, 0);
  });
});

describe("3. Schedule A 5-Year Public Support Test (Part II §170(b)(1)(A)(vi) & Part III §509(a)(2))", () => {
  it("16. clips default preset $450K major donor via 2% cap, dropping Public Support from 62.0% to 36.8% warning", () => {
    const res = calculateScheduleAPublicSupport(
      defaultPreset.scheduleAYears,
      defaultPreset.majorDonors,
      "170b1Avi"
    );
    assert.equal(res.fiveYearTotalSupportCents, 165_500_000);
    assert.equal(res.twoPercentCapCents, 3_310_000); // $33,100
    assert.equal(Number(res.uncappedPublicSupportPct.toFixed(1)), 62.0);
    assert.equal(Number(res.actualPublicSupportPct.toFixed(1)), 36.8);
    assert.equal(res.status, "WARNING_NEAR_CLIFF");

    // Public charity donor ($185K) is exempt from 2% cap
    const pubCharity = res.donors.find((d) => d.isPublicCharityOrGovt);
    assert.equal(pubCharity?.excessDisallowedCents, 0);

    // Private foundation donor ($450K) has $416,900 excess disallowed
    const privDonor = res.donors.find((d) => !d.isPublicCharityOrGovt);
    assert.equal(privDonor?.excessDisallowedCents, 41_690_000);
  });

  it("17. detects 10%-33.32% Facts & Circumstances danger zone on Tipping Alert preset and solves exact grassroots needed", () => {
    const res = calculateScheduleAPublicSupport(
      tippingPreset.scheduleAYears,
      tippingPreset.majorDonors,
      "170b1Avi"
    );
    assert.ok(res.actualPublicSupportPct < 33.3333);
    assert.ok(res.actualPublicSupportPct > 10.0);
    assert.equal(res.status, "DANGER_FACTS_AND_CIRCUMSTANCES");
    assert.ok(res.broadPublicNeededFor3333Cents > 0);
    assert.ok(res.broadPublicNeededFor4000Cents > res.broadPublicNeededFor3333Cents);

    // Adding exactly broadPublicNeededFor3333Cents of broad gifts lifts Public Support >= 33.33%
    const boostedYears = tippingPreset.scheduleAYears.map((y, idx) =>
      idx === 4
        ? {
            ...y,
            giftsGrantsContributionsCents:
              y.giftsGrantsContributionsCents +
              res.broadPublicNeededFor3333Cents,
          }
        : y
    );
    const boosted = calculateScheduleAPublicSupport(
      boostedYears,
      tippingPreset.majorDonors,
      "170b1Avi"
    );
    assert.ok(boosted.actualPublicSupportPct >= 33.3333);
  });

  it("18. solves broad public fundraising target needed to reach 40.0% safe buffer on default preset", () => {
    const res = calculateScheduleAPublicSupport(
      defaultPreset.scheduleAYears,
      defaultPreset.majorDonors,
      "170b1Avi"
    );
    assert.equal(res.broadPublicNeededFor3333Cents, 0);
    assert.ok(res.broadPublicNeededFor4000Cents > 0);

    const boostedYears = defaultPreset.scheduleAYears.map((y, idx) =>
      idx === 4
        ? {
            ...y,
            giftsGrantsContributionsCents:
              y.giftsGrantsContributionsCents +
              res.broadPublicNeededFor4000Cents,
          }
        : y
    );
    const boosted = calculateScheduleAPublicSupport(
      boostedYears,
      defaultPreset.majorDonors,
      "170b1Avi"
    );
    assert.ok(boosted.actualPublicSupportPct >= 40.0);
    assert.equal(boosted.status, "PASS_AUTOMATIC");
  });

  it("19. computes exact major-donor cushion before tipping below 33.33%", () => {
    const res = calculateScheduleAPublicSupport(
      defaultPreset.scheduleAYears,
      defaultPreset.majorDonors,
      "170b1Avi"
    );
    assert.equal(
      res.cushionBeforeTippingCents,
      res.cappedPublicSupportCents * 3 - res.fiveYearTotalSupportCents
    );
    assert.equal(res.cushionBeforeTippingCents, 17_260_000); // $172,600
  });

  it("20. flags FAIL_PRIVATE_FOUNDATION_TIPPING when Part II support falls below 10.0%", () => {
    const tinySupport = tippingPreset.scheduleAYears.map((y) => ({
      ...y,
      giftsGrantsContributionsCents: 10_000_00,
      investmentIncomeCents: 200_000_00,
    }));
    const res = calculateScheduleAPublicSupport(tinySupport, [], "170b1Avi");
    assert.ok(res.actualPublicSupportPct < 10.0);
    assert.equal(res.status, "FAIL_PRIVATE_FOUNDATION_TIPPING");
  });

  it("21. evaluates Schedule A Part III §509(a)(2) dual test including exempt-function revenue and disqualified-person full exclusion", () => {
    const res = calculateScheduleAPublicSupport(
      museumPreset.scheduleAYears,
      museumPreset.majorDonors,
      "509a2"
    );
    assert.ok(res.fiveYearExemptFunctionCents > 0);
    assert.ok(res.actualPublicSupportPct > 50);
    assert.equal(res.passesInvestmentTest509a2, true);
    assert.equal(res.status, "PASS_AUTOMATIC");

    // Substantial contributor (> 2% AND > $5,000) is fully excluded under Part III §509(a)(2)
    const disq = res.donors.find((d) => !d.isPublicCharityOrGovt);
    assert.equal(disq?.countableCents, 0);
    assert.equal(disq?.excessDisallowedCents, 65_000_000);
  });

  it("22. fails Part III §509(a)(2) if investment income + net UBI exceeds 33.33%", () => {
    const heavyInvYears = museumPreset.scheduleAYears.map((y) => ({
      ...y,
      investmentIncomeCents: 2_500_000_00,
    }));
    const res = calculateScheduleAPublicSupport(
      heavyInvYears,
      museumPreset.majorDonors,
      "509a2"
    );
    assert.ok(res.investmentAndUbiPct > 33.3333);
    assert.equal(res.passesInvestmentTest509a2, false);
    assert.equal(res.status, "FAIL_PRIVATE_FOUNDATION_TIPPING");
  });
});

describe("4. ASC 958 Net Assets Rollforward (Without vs. With Donor Restrictions)", () => {
  it("23. reconciles Without Restrictions, With Restrictions, and Total Net Assets to exact $0.00 variance", () => {
    const part9 = calculateFunctionalExpenses(
      defaultPreset.expenses,
      defaultPreset.profile
    );
    const asc = calculateAsc958Rollforward(
      defaultPreset.profile,
      defaultPreset.restrictedGrants,
      part9.totalExpensesCents
    );
    assert.equal(asc.totalNetAssets.tieOutVarianceCents, 0);
    assert.equal(
      asc.withoutRestrictions.releasesFromRestrictionCents,
      asc.withRestrictions.releasesToUnrestrictedCents
    );
    assert.equal(
      asc.withoutRestrictions.endingCents + asc.withRestrictions.endingCents,
      asc.totalNetAssets.endingCents
    );
    assert.equal(asc.hasOverReleaseWarning, false);
  });

  it("24. flags over-release warning when a grant releases more than Beginning + Additions while preserving $0.00 total tie-out", () => {
    const badGrants = [
      {
        ...defaultPreset.restrictedGrants[0],
        beginningBalanceCents: 10_000_00,
        newAdditionsCents: 5_000_00,
        releasesToUnrestrictedCents: 20_000_00,
      },
    ];
    const asc = calculateAsc958Rollforward(
      defaultPreset.profile,
      badGrants,
      100_000_00
    );
    assert.equal(asc.hasOverReleaseWarning, true);
    assert.equal(asc.grants[0].endingBalanceCents, -5_000_00);
    assert.equal(asc.totalNetAssets.tieOutVarianceCents, 0);
  });

  it("25. handles empty restricted grant schedules cleanly with $0.00 tie-out", () => {
    const asc = calculateAsc958Rollforward(
      ezPreset.profile,
      [],
      100_000_00
    );
    assert.equal(asc.withRestrictions.beginningCents, 0);
    assert.equal(asc.withRestrictions.endingCents, 0);
    assert.equal(asc.totalNetAssets.tieOutVarianceCents, 0);
    assert.equal(asc.hasOverReleaseWarning, false);
  });
});

describe("5. IRC §512(a)(6) NAICS UBIT Siloing Engine", () => {
  it("26. blocks Silo B loss (-$13,000) from offsetting Silo A profit (+$24,000), applies $1,000 deduction, 21% tax & siloing surcharge", () => {
    const res = calculateUbitSiloing(defaultPreset.ubitSilos);
    assert.equal(res.form990TRequired, true);
    assert.equal(res.totalGrossUbiCents, 8_200_000); // $48K + $34K
    assert.equal(res.aggregatePositiveSiloIncomeCents, 2_400_000); // $24,000
    assert.equal(res.totalDisallowedCrossSiloLossesCents, 1_300_000); // $13,000
    assert.equal(res.specificDeductionCents, 100_000); // $1,000
    assert.equal(res.netTaxableUbiCents, 2_300_000); // $23,000
    assert.equal(res.estimatedUbitTaxCents, 483_000); // 21% * $23,000 = $4,830
    assert.equal(res.naiveNettedTaxCents, 210_000); // 21% * ($24K - $13K - $1K) = $2,100
    assert.equal(res.siloingTaxPenaltyCents, 273_000); // $2,730 siloing surcharge
  });

  it("27. applies 80% IRC §172(a)(2) silo-specific NOL cap on profitable silos and carries forward loss-silo NOLs separately", () => {
    const res = calculateUbitSiloing([
      {
        id: "cap-1",
        naicsCode: "541800",
        activityName: "Ad Sales with Large Prior NOL",
        grossRevenueCents: 100_000_00,
        directExpensesCents: 50_000_00,
        allocatedOverheadCents: 0,
        priorYearSiloNolCents: 60_000_00, // Exceeds 80% of $50K ($40K max usable)
      },
      {
        id: "cap-2",
        naicsCode: "722511",
        activityName: "Unrelated Cafe Loss",
        grossRevenueCents: 20_000_00,
        directExpensesCents: 35_000_00,
        allocatedOverheadCents: 5_000_00,
        priorYearSiloNolCents: 10_000_00,
      },
    ]);
    assert.equal(res.silos[0].nolAppliedCents, 40_000_00); // 80% of $50K
    assert.equal(res.silos[0].siloTaxableIncomeCents, 10_000_00);
    assert.equal(res.silos[0].endingSiloNolCarryforwardCents, 20_000_00);
    assert.equal(res.silos[1].disallowedCrossSiloLossCents, 20_000_00);
    assert.equal(res.silos[1].endingSiloNolCarryforwardCents, 30_000_00);
  });

  it("28. computes museum 3-silo UBIT non-netting accurately", () => {
    const res = calculateUbitSiloing(museumPreset.ubitSilos);
    assert.equal(res.form990TRequired, true);
    assert.equal(res.silos[0].nolAppliedCents, 1_000_000); // $10K NOL applied
    assert.equal(res.silos[0].siloTaxableIncomeCents, 5_200_000); // $52K
    assert.equal(res.silos[1].siloTaxableIncomeCents, 0);
    assert.equal(res.silos[1].disallowedCrossSiloLossCents, 2_800_000); // $28K trapped
    assert.equal(res.silos[1].endingSiloNolCarryforwardCents, 4_200_000); // $42K carryforward
    assert.equal(res.silos[2].siloTaxableIncomeCents, 1_900_000); // $19K
    assert.equal(res.aggregatePositiveSiloIncomeCents, 7_100_000); // $71K
    assert.equal(res.netTaxableUbiCents, 7_000_000); // $70K after $1K deduction
    assert.equal(res.estimatedUbitTaxCents, 1_470_000); // $14,700
  });

  it("29. marks Form 990-T not required when gross UBI is under $1,000 threshold", () => {
    const res = calculateUbitSiloing([
      {
        id: "tiny",
        naicsCode: "541800",
        activityName: "Small flyer ad",
        grossRevenueCents: 95_000, // $950 < $1,000
        directExpensesCents: 20_000,
        allocatedOverheadCents: 0,
        priorYearSiloNolCents: 0,
      },
    ]);
    assert.equal(res.form990TRequired, false);
    assert.equal(res.specificDeductionCents, 75_000);
    assert.equal(res.netTaxableUbiCents, 0);
    assert.equal(res.estimatedUbitTaxCents, 0);
  });

  it("30. verifies formatting helpers and runFullAnalysis across all 4 built-in presets", () => {
    assert.equal(formatCurrencyCents(-125_000), "-$1,250");
    assert.equal(formatExactCurrencyCents(125_050), "$1,250.50");
    assert.equal(formatPercent(33.3333, 2), "33.33%");

    for (const preset of NONPROFIT_PRESETS) {
      const analysis = runFullAnalysis(preset);
      assert.equal(analysis.functionalExpenses.tieOutVarianceCents, 0);
      assert.equal(analysis.asc958.totalNetAssets.tieOutVarianceCents, 0);
      assert.ok(["990-N", "990-EZ", "990"].includes(analysis.filingTier.tier));
    }
  });
});

describe("6. CLI End-to-End Execution, Output Formats & CI Guardrails", () => {
  it("31. prints usage banner for --help and version string for --version", () => {
    const helpRes = runCli(["--help"]);
    assert.equal(helpRes.status, 0);
    assert.ok(helpRes.stdout.includes("form990 v1.0.0"));
    assert.ok(helpRes.stdout.includes("--demo"));
    assert.ok(helpRes.stdout.includes("--input"));
    assert.ok(helpRes.stdout.includes("https://form990.hanzilla.co"));

    const verRes = runCli(["--version"]);
    assert.equal(verRes.status, 0);
    assert.equal(verRes.stdout.trim(), "1.0.0");
  });

  it("32. runs --demo in Markdown, --json, and --csv formats with $0.00 tie-outs", () => {
    const mdRes = runCli(["--demo"]);
    assert.equal(mdRes.status, 0);
    assert.ok(mdRes.stdout.includes("Harborlight Community Youth Foundation"));
    assert.ok(mdRes.stdout.includes("WARNING_NEAR_CLIFF"));
    assert.ok(mdRes.stdout.includes("$4,830.00"));

    const jsonRes = runCli(["--demo", "--json"]);
    assert.equal(jsonRes.status, 0);
    const parsed = JSON.parse(jsonRes.stdout);
    assert.equal(parsed.filingTier.tier, "990");
    assert.equal(parsed.functionalExpenses.tieOutVarianceCents, 0);
    assert.equal(parsed.asc958.totalNetAssets.tieOutVarianceCents, 0);
    assert.equal(parsed.ubit.estimatedUbitTaxCents, 483_000);

    const csvRes = runCli(["--demo", "--csv"]);
    assert.equal(csvRes.status, 0);
    assert.ok(csvRes.stdout.startsWith("section,metric,value,notes\n"));
    assert.ok(csvRes.stdout.includes("ubit_512a6,estimated_ubit_tax_usd,4830.00"));
  });

  it("33. loads JSON workspace via --input <file.json> and supports subcommands (tier, part9, schedule-a, asc958, ubit)", () => {
    const inputRes = runCli([
      "--input",
      "samples/museum-ubit-509a2.json",
      "--json",
    ]);
    assert.equal(inputRes.status, 0);
    const data = JSON.parse(inputRes.stdout);
    assert.equal(data.profile.orgName, "Pacific Maritime Heritage Museum");
    assert.equal(data.scheduleA.testType, "509a2");
    assert.equal(data.scheduleA.status, "PASS_AUTOMATIC");

    const part9Csv = runCli([
      "part9",
      "--input",
      "samples/youth-501c3-default.json",
      "--csv",
    ]);
    assert.ok(part9Csv.stdout.startsWith("part_ix_line,label,allocation_basis"));
    assert.ok(part9Csv.stdout.includes("Line 25,Total Functional Expenses"));

    const ubitCsv = runCli([
      "ubit",
      "--input",
      "samples/museum-ubit-509a2.json",
      "--csv",
    ]);
    assert.ok(ubitCsv.stdout.startsWith("naics_code,activity_name,gross_revenue_usd"));
    assert.ok(ubitCsv.stdout.includes("812930"));
  });

  it("34. applies --days-late and --test-type scenario overrides dynamically", () => {
    const res = runCli([
      "--demo",
      "--days-late",
      "25",
      "--test-type",
      "509a2",
      "--json",
    ]);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.filingTier.estimatedLatePenaltyCents, 300_000); // 25 * $120 = $3,000
    assert.equal(parsed.scheduleA.testType, "509a2");
  });

  it("35. writes output to disk with -o and exports valid JSON via sample command", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "form990-cli-test-"));
    const outFile = path.join(tmpDir, "report.json");
    try {
      const res = runCli([
        "sample",
        "--preset",
        "small-990ez-charity",
        "-o",
        outFile,
      ]);
      assert.equal(res.status, 0);
      const written = JSON.parse(fs.readFileSync(outFile, "utf8"));
      assert.equal(written.id, "small-990ez-charity");
      assert.equal(written.profile.orgName, "Oakridge Neighborhood Food Pantry");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("36. triggers CI exit code 2 for --fail-on-tipping on Tipping Alert preset and exits 0 on safe preset", () => {
    const failRes = runCli(
      [
        "schedule-a",
        "--input",
        "samples/major-donor-tipping-alert.json",
        "--fail-on-tipping",
      ],
      true
    );
    assert.equal(failRes.status, 2);
    assert.ok(failRes.stdout.includes("DANGER_FACTS_AND_CIRCUMSTANCES"));

    const passRes = runCli([
      "schedule-a",
      "--input",
      "samples/museum-ubit-509a2.json",
      "--fail-on-tipping",
    ]);
    assert.equal(passRes.status, 0);
  });

  it("37. triggers CI exit code 2 for --fail-on-program-below when program ratio is below threshold", () => {
    const failRes = runCli(
      ["--demo", "--fail-on-program-below", "85"],
      true
    );
    assert.equal(failRes.status, 2);

    const passRes = runCli(["--demo", "--fail-on-program-below", "75"]);
    assert.equal(passRes.status, 0);
  });

  it("38. returns exit code 1 with clear error message on missing input file or unknown preset", () => {
    const missing = runCli(["--input", "samples/does-not-exist.json"], true);
    assert.equal(missing.status, 1);
    assert.ok(missing.stderr.includes("Input file not found"));

    const badPreset = runCli(["--demo", "--preset", "invalid-id"], true);
    assert.equal(badPreset.status, 1);
    assert.ok(badPreset.stderr.includes("Unknown --preset"));

    // Verify normalizeWorkspaceInput rejects non-objects
    assert.throws(() => normalizeWorkspaceInput(null), /must be a JSON object/);
  });
});
