/**
 * Nonprofit990Sheet Core Engine (Zero-Dependency Node.js ESM)
 * Exact integer-cent mathematical parity with https://form990.hanzilla.co
 *
 * Modules:
 *  1. IRS Form 990-N / 990-EZ / Full Form 990 Filing Tier, Form 8868 Deadlines & IRC §6652(c) Penalties
 *  2. Form 990 Part IX Functional Expense Allocation ($0.00 Penny Tie-Out) & Charity Watchdog Ratios
 *  3. Schedule A 5-Year Public Support Test — Part II §170(b)(1)(A)(vi) (2% Excess Cap + Tipping Solver) & Part III §509(a)(2)
 *  4. ASC 958 Net Assets With/Without Donor Restrictions Rollforward ($0.00 Tie-Out)
 *  5. IRC §512(a)(6) NAICS UBIT Siloing ($1,000 Threshold, 80% Silo NOL Cap, 21% Tax & Siloing Surcharge)
 */

import { NONPROFIT_PRESETS, getPresetById } from "./presets.mjs";

export { NONPROFIT_PRESETS, getPresetById };

export const FORM_990N_MAX_AVG_RECEIPTS_CENTS = 5_000_000; // $50,000
export const FORM_990EZ_MAX_RECEIPTS_CENTS = 20_000_000; // $200,000
export const FORM_990EZ_MAX_ASSETS_CENTS = 50_000_000; // $500,000
export const LARGE_ORG_PENALTY_THRESHOLD_CENTS = 120_000_000; // $1,200,000
export const SMALL_DAILY_PENALTY_CENTS = 2_000; // $20/day
export const LARGE_DAILY_PENALTY_CENTS = 12_000; // $120/day
export const SMALL_MAX_PENALTY_CAP_CENTS = 1_200_000; // $12,000 (or 5% receipts)
export const LARGE_MAX_PENALTY_CAP_CENTS = 6_000_000; // $60,000
export const UBIT_FILING_THRESHOLD_CENTS = 100_000; // $1,000 gross UBI
export const UBIT_SPECIFIC_DEDUCTION_CENTS = 100_000; // $1,000 §512(b)(12)
export const CORPORATE_UBIT_RATE = 0.21; // 21% flat IRC §11
export const PUBLIC_SUPPORT_PASS_PCT = 33.333333; // 1/3 statutory threshold
export const PUBLIC_SUPPORT_FACTS_FLOOR_PCT = 10.0;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function formatCurrencyCents(cents, showDecimals = false) {
  const safe = Number.isFinite(cents) ? cents : 0;
  const neg = safe < 0;
  const absDollars = Math.abs(safe) / 100;
  const formatted = absDollars.toLocaleString("en-US", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return neg ? `-$${formatted}` : `$${formatted}`;
}

export function formatExactCurrencyCents(cents) {
  return formatCurrencyCents(cents, true);
}

export function formatPercent(pct, decimals = 1) {
  const safe = Number.isFinite(pct) ? pct : 0;
  return `${safe.toFixed(decimals)}%`;
}

function addMonthsLabel(baseYear, baseMonth1Based, addMonths) {
  const clampedMonth = Math.min(12, Math.max(1, Math.round(baseMonth1Based)));
  const totalMonths = clampedMonth - 1 + addMonths;
  const targetYear = baseYear + Math.floor(totalMonths / 12);
  const targetMonthIdx = ((totalMonths % 12) + 12) % 12;
  return `${MONTH_NAMES[targetMonthIdx]} 15, ${targetYear}`;
}

function formatFiscalYearEnd(taxYear, fyeMonth) {
  const m = Math.min(12, Math.max(1, Math.round(fyeMonth)));
  const isLeap =
    (taxYear % 4 === 0 && taxYear % 100 !== 0) || taxYear % 400 === 0;
  const lastDay = m === 2 && isLeap ? 29 : MONTH_DAYS[m - 1];
  return `${MONTH_NAMES[m - 1]} ${lastDay}, ${taxYear}`;
}

/**
 * 1. IRS Form 990 / 990-EZ / 990-N Filing Tier, Statutory Deadlines & IRC §6652(c) Late Penalty Engine
 */
export function calculateFilingTierAndDeadlines(profile) {
  const avg3Yr = Math.max(
    0,
    Math.round(Number(profile.prior3YrAvgGrossReceiptsCents) || 0)
  );
  const receipts = Math.max(
    0,
    Math.round(Number(profile.currentGrossReceiptsCents) || 0)
  );
  const assets = Math.max(
    0,
    Math.round(Number(profile.totalAssetsEndOfYearCents) || 0)
  );
  const fyeMonth = Math.min(
    12,
    Math.max(1, Math.round(Number(profile.fiscalYearEndMonth) || 12))
  );
  const taxYear = Math.round(Number(profile.taxYear) || 2025);
  const daysLate = Math.max(0, Math.round(Number(profile.daysLateFiled) || 0));

  let tier;
  let tierLabel;
  let reason;

  if (
    receipts >= FORM_990EZ_MAX_RECEIPTS_CENTS ||
    assets >= FORM_990EZ_MAX_ASSETS_CENTS
  ) {
    tier = "990";
    tierLabel = "Full IRS Form 990";
    if (
      receipts >= FORM_990EZ_MAX_RECEIPTS_CENTS &&
      assets >= FORM_990EZ_MAX_ASSETS_CENTS
    ) {
      reason =
        "Gross receipts >= $200,000 AND total assets >= $500,000 — Full Form 990 with Part IX Functional Expenses is mandatory.";
    } else if (receipts >= FORM_990EZ_MAX_RECEIPTS_CENTS) {
      reason =
        "Gross receipts >= $200,000 — Full Form 990 (including Part IX Functional Expenses & Part VI Governance) is mandatory.";
    } else {
      reason =
        "End-of-year total assets >= $500,000 — Full Form 990 is mandatory even though gross receipts are under $200,000.";
    }
  } else if (avg3Yr <= FORM_990N_MAX_AVG_RECEIPTS_CENTS) {
    tier = "990-N";
    tierLabel = "Form 990-N (e-Postcard)";
    reason =
      "3-year average gross receipts <= $50,000 (and current receipts < $200K, assets < $500K) — eligible for Form 990-N e-Postcard (may optionally file 990-EZ or 990).";
  } else {
    tier = "990-EZ";
    tierLabel = "Form 990-EZ (Short Form)";
    reason =
      "Gross receipts < $200,000 AND total assets < $500,000 (with 3-year average > $50,000) — eligible for Form 990-EZ + Schedule A.";
  }

  const isLargeOrgPenaltyTier = receipts > LARGE_ORG_PENALTY_THRESHOLD_CENTS;
  const dailyPenaltyCents =
    tier === "990-N"
      ? 0
      : isLargeOrgPenaltyTier
        ? LARGE_DAILY_PENALTY_CENTS
        : SMALL_DAILY_PENALTY_CENTS;

  const fivePctReceiptsCents = Math.round(receipts * 0.05);
  const maxPenaltyCapCents =
    tier === "990-N"
      ? 0
      : isLargeOrgPenaltyTier
        ? LARGE_MAX_PENALTY_CAP_CENTS
        : Math.min(SMALL_MAX_PENALTY_CAP_CENTS, fivePctReceiptsCents);

  const estimatedLatePenaltyCents =
    tier === "990-N"
      ? 0
      : Math.min(daysLate * dailyPenaltyCents, maxPenaltyCapCents);

  return {
    tier,
    tierLabel,
    reason,
    fiscalYearEndLabel: formatFiscalYearEnd(taxYear, fyeMonth),
    originalDueDateLabel: addMonthsLabel(taxYear, fyeMonth, 5),
    extendedDueDateLabel: addMonthsLabel(taxYear, fyeMonth, 11),
    isLargeOrgPenaltyTier,
    dailyPenaltyCents,
    maxPenaltyCapCents,
    estimatedLatePenaltyCents,
    autoRevocationWarning:
      "IRC §6033(j): Failing to file Form 990, 990-EZ, or 990-N for 3 consecutive tax years causes automatic revocation of 501(c)(3) tax-exempt status.",
  };
}

/**
 * 2. Form 990 Part IX Functional Expense Allocation & Charity Watchdog Ratios
 * Enforces exact $0.00 tie-out per line and in grand total.
 */
export function calculateFunctionalExpenses(lines, profile) {
  const safeLines = Array.isArray(lines) ? lines : [];
  const computedLines = safeLines.map((line, idx) => {
    const totalCents = Math.max(0, Math.round(Number(line.totalCents) || 0));
    const pRaw = Math.max(0, Number(line.programPct) || 0);
    const mRaw = Math.max(0, Number(line.mgPct) || 0);
    const fRaw = Math.max(0, Number(line.fundraisingPct) || 0);
    const rawSum = pRaw + mRaw + fRaw;

    const normP = rawSum > 0 ? (pRaw / rawSum) * 100 : 100;
    const normM = rawSum > 0 ? (mRaw / rawSum) * 100 : 0;
    const normF = rawSum > 0 ? (fRaw / rawSum) * 100 : 0;
    const weightMismatch = Math.abs(rawSum - 100) > 0.01;

    let programCents = Math.round((totalCents * normP) / 100);
    let mgCents = Math.round((totalCents * normM) / 100);
    let fundraisingCents = Math.round((totalCents * normF) / 100);

    // Deterministic penny tie-out: absorb +/- 1 cent rounding residual into largest weighted bucket
    const diff = totalCents - (programCents + mgCents + fundraisingCents);
    if (diff !== 0) {
      if (normP >= normM && normP >= normF) {
        programCents += diff;
      } else if (normM >= normF) {
        mgCents += diff;
      } else {
        fundraisingCents += diff;
      }
    }

    const lineTieOutVarianceCents =
      totalCents - (programCents + mgCents + fundraisingCents);

    return {
      id: line.id || `line-${idx + 1}`,
      partIXLine: line.partIXLine || `Line ${idx + 1}`,
      label: line.label || `Expense ${idx + 1}`,
      allocationBasis: line.allocationBasis || "custom",
      programPct: pRaw,
      mgPct: mRaw,
      fundraisingPct: fRaw,
      totalCents,
      normalizedProgramPct: normP,
      normalizedMgPct: normM,
      normalizedFundraisingPct: normF,
      weightMismatch,
      programCents,
      mgCents,
      fundraisingCents,
      lineTieOutVarianceCents,
    };
  });

  const totalExpensesCents = computedLines.reduce(
    (acc, l) => acc + l.totalCents,
    0
  );
  const totalProgramCents = computedLines.reduce(
    (acc, l) => acc + l.programCents,
    0
  );
  const totalMgCents = computedLines.reduce((acc, l) => acc + l.mgCents, 0);
  const totalFundraisingCents = computedLines.reduce(
    (acc, l) => acc + l.fundraisingCents,
    0
  );
  const tieOutVarianceCents =
    totalExpensesCents -
    (totalProgramCents + totalMgCents + totalFundraisingCents);

  const programRatioPct =
    totalExpensesCents > 0
      ? (totalProgramCents / totalExpensesCents) * 100
      : 0;
  const mgRatioPct =
    totalExpensesCents > 0 ? (totalMgCents / totalExpensesCents) * 100 : 0;
  const fundraisingRatioPct =
    totalExpensesCents > 0
      ? (totalFundraisingCents / totalExpensesCents) * 100
      : 0;

  const charityNavigatorGrade =
    programRatioPct >= 75
      ? "STRONG"
      : programRatioPct >= 65
        ? "WATCH"
        : "BELOW_BENCHMARK";

  const contributedCents = Math.max(
    0,
    Math.round(Number(profile?.totalContributedRevenueCents) || 0)
  );
  const costToRaiseOneDollar =
    contributedCents > 0 ? totalFundraisingCents / contributedCents : 0;

  const fundraisingEfficiencyGrade =
    costToRaiseOneDollar <= 0.2
      ? "EXCELLENT"
      : costToRaiseOneDollar <= 0.35
        ? "ACCEPTABLE"
        : "HIGH_COST";

  const liquidCents = Math.max(
    0,
    Math.round(Number(profile?.unrestrictedLiquidAssetsCents) || 0)
  );
  const monthlyBurnCents = totalExpensesCents / 12;
  const workingCapitalReserveMonths =
    monthlyBurnCents > 0 ? liquidCents / monthlyBurnCents : 0;

  const reserveGrade =
    workingCapitalReserveMonths >= 6
      ? "STRONG"
      : workingCapitalReserveMonths >= 3
        ? "ADEQUATE"
        : "LOW_RESERVE";

  return {
    lines: computedLines,
    totalExpensesCents,
    totalProgramCents,
    totalMgCents,
    totalFundraisingCents,
    tieOutVarianceCents,
    programRatioPct,
    mgRatioPct,
    fundraisingRatioPct,
    charityNavigatorGrade,
    costToRaiseOneDollar,
    fundraisingEfficiencyGrade,
    workingCapitalReserveMonths,
    reserveGrade,
    hasAnyWeightMismatch: computedLines.some((l) => l.weightMismatch),
  };
}

/**
 * 3. Schedule A 5-Year Rolling Public Support Test
 * Supports Part II §170(b)(1)(A)(vi) (2% Excess Contributor Cap) and Part III §509(a)(2) (dual 33.33% test)
 */
export function calculateScheduleAPublicSupport(
  years,
  majorDonors,
  testType = "170b1Avi"
) {
  const safeYears = Array.isArray(years) ? years : [];
  const safeDonors = Array.isArray(majorDonors) ? majorDonors : [];
  const resolvedTestType = testType === "509a2" ? "509a2" : "170b1Avi";

  const fiveYearGiftsGrantsCents = safeYears.reduce(
    (acc, y) =>
      acc +
      Math.max(0, Math.round(Number(y.giftsGrantsContributionsCents) || 0)) +
      Math.max(0, Math.round(Number(y.membershipFeesCents) || 0)) +
      Math.max(0, Math.round(Number(y.taxRevenuesCents) || 0)),
    0
  );

  const fiveYearExemptFunctionCents = safeYears.reduce(
    (acc, y) =>
      acc + Math.max(0, Math.round(Number(y.exemptFunctionRevenueCents) || 0)),
    0
  );

  const fiveYearInvestmentAndUbiCents = safeYears.reduce(
    (acc, y) =>
      acc +
      Math.max(0, Math.round(Number(y.investmentIncomeCents) || 0)) +
      Math.max(0, Math.round(Number(y.netUbiCents) || 0)),
    0
  );

  const fiveYearOtherCents = safeYears.reduce(
    (acc, y) => acc + Math.max(0, Math.round(Number(y.otherIncomeCents) || 0)),
    0
  );

  // Part II (§170(b)(1)(A)(vi)): Total support excludes Line 12 exempt-function gross receipts
  // Part III (§509(a)(2)): Total support includes exempt-function gross receipts
  const fiveYearTotalSupportCents =
    resolvedTestType === "170b1Avi"
      ? fiveYearGiftsGrantsCents +
        fiveYearInvestmentAndUbiCents +
        fiveYearOtherCents
      : fiveYearGiftsGrantsCents +
        fiveYearExemptFunctionCents +
        fiveYearInvestmentAndUbiCents +
        fiveYearOtherCents;

  const uncappedPublicSupportCents =
    resolvedTestType === "170b1Avi"
      ? fiveYearGiftsGrantsCents
      : fiveYearGiftsGrantsCents + fiveYearExemptFunctionCents;

  const computeDonorExcessForTotal = (totalSupportCents) => {
    const capCents = Math.round(totalSupportCents * 0.02);
    let totalExcess = 0;
    const computedDonors = safeDonors.map((d, idx) => {
      const amt = Math.max(0, Math.round(Number(d.fiveYearTotalCents) || 0));
      const base = {
        id: d.id || `donor-${idx + 1}`,
        label: d.label || `Major Donor ${idx + 1}`,
        isPublicCharityOrGovt: Boolean(d.isPublicCharityOrGovt),
        fiveYearTotalCents: amt,
        twoPercentCapCents: capCents,
      };
      if (base.isPublicCharityOrGovt) {
        return {
          ...base,
          countableCents: amt,
          excessDisallowedCents: 0,
        };
      }
      if (resolvedTestType === "170b1Avi") {
        // Part II Line 5: Only the excess OVER 2% of 5-year total support is excluded
        const countable = Math.min(amt, capCents);
        const excess = Math.max(0, amt - capCents);
        totalExcess += excess;
        return {
          ...base,
          countableCents: countable,
          excessDisallowedCents: excess,
        };
      } else {
        // Part III §509(a)(2): Substantial contributors (> 2% AND > $5,000) are Disqualified Persons — full amount excluded from Line 7a public support
        const isSubstantial = amt > capCents && amt > 500_000;
        const countable = isSubstantial ? 0 : amt;
        const excess = isSubstantial ? amt : 0;
        totalExcess += excess;
        return {
          ...base,
          countableCents: countable,
          excessDisallowedCents: excess,
        };
      }
    });
    return { capCents, totalExcess, computedDonors };
  };

  const { capCents, totalExcess, computedDonors } = computeDonorExcessForTotal(
    fiveYearTotalSupportCents
  );

  const cappedPublicSupportCents = Math.max(
    0,
    uncappedPublicSupportCents - totalExcess
  );

  const uncappedPublicSupportPct =
    fiveYearTotalSupportCents > 0
      ? (uncappedPublicSupportCents / fiveYearTotalSupportCents) * 100
      : 0;

  const actualPublicSupportPct =
    fiveYearTotalSupportCents > 0
      ? (cappedPublicSupportCents / fiveYearTotalSupportCents) * 100
      : 0;

  const capDropPercentagePoints = Math.max(
    0,
    uncappedPublicSupportPct - actualPublicSupportPct
  );

  const investmentAndUbiPct =
    fiveYearTotalSupportCents > 0
      ? (fiveYearInvestmentAndUbiCents / fiveYearTotalSupportCents) * 100
      : 0;

  // Part III §509(a)(2) requires investment + net UBI <= 33.33%
  const passesInvestmentTest509a2 =
    resolvedTestType === "170b1Avi" ||
    investmentAndUbiPct <= PUBLIC_SUPPORT_PASS_PCT;

  const evalPctWithAddedBroadPublic = (addCents) => {
    const newTotal = fiveYearTotalSupportCents + addCents;
    if (newTotal <= 0) return 0;
    const { totalExcess: newExcess } = computeDonorExcessForTotal(newTotal);
    const newCapped = Math.max(
      0,
      uncappedPublicSupportCents + addCents - newExcess
    );
    return (newCapped / newTotal) * 100;
  };

  const solveBroadPublicNeeded = (targetPct) => {
    if (fiveYearTotalSupportCents === 0) return 0;
    if (actualPublicSupportPct >= targetPct) return 0;
    let lo = 0;
    let hi = Math.max(fiveYearTotalSupportCents * 4, 100_000_000);
    while (evalPctWithAddedBroadPublic(hi) < targetPct && hi < 1e14) {
      hi *= 2;
    }
    for (let i = 0; i < 60; i++) {
      const mid = Math.floor((lo + hi) / 2);
      if (evalPctWithAddedBroadPublic(mid) >= targetPct) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    // Round up to nearest whole dollar for clean fundraising target
    return Math.ceil(hi / 100) * 100;
  };

  const broadPublicNeededFor3333Cents = solveBroadPublicNeeded(
    PUBLIC_SUPPORT_PASS_PCT
  );
  const broadPublicNeededFor4000Cents = solveBroadPublicNeeded(40.0);

  // Cushion: how much additional excess major-donor contribution (denominator-only above 2% cap) can be absorbed before dropping below 33.33%
  let cushionBeforeTippingCents = 0;
  if (
    actualPublicSupportPct >= PUBLIC_SUPPORT_PASS_PCT &&
    fiveYearTotalSupportCents > 0
  ) {
    const rawCushion = Math.floor(
      cappedPublicSupportCents * 3 - fiveYearTotalSupportCents
    );
    cushionBeforeTippingCents = Math.max(0, rawCushion);
  }

  let status;
  let statusLabel;

  if (
    actualPublicSupportPct >= PUBLIC_SUPPORT_PASS_PCT &&
    passesInvestmentTest509a2
  ) {
    if (actualPublicSupportPct < 40.0) {
      status = "WARNING_NEAR_CLIFF";
      statusLabel =
        "Passes 33.33% — Thin Cushion Warning (Near Tipping Cliff)";
    } else {
      status = "PASS_AUTOMATIC";
      statusLabel = "Passes 33.33% Automatic Public Charity Test";
    }
  } else if (
    resolvedTestType === "170b1Avi" &&
    actualPublicSupportPct >= PUBLIC_SUPPORT_FACTS_FLOOR_PCT
  ) {
    status = "DANGER_FACTS_AND_CIRCUMSTANCES";
    statusLabel =
      "Below 33.33% — 10% Facts & Circumstances Danger Zone (Schedule A Part II Line 17b Required)";
  } else {
    status = "FAIL_PRIVATE_FOUNDATION_TIPPING";
    statusLabel =
      resolvedTestType === "509a2" && !passesInvestmentTest509a2
        ? "FAILS §509(a)(2) 33.33% Investment/UBI Cap — Private Foundation Tipping Risk"
        : "FAILS Public Support Floor — Private Foundation Tipping Triggered";
  }

  return {
    testType: resolvedTestType,
    testLabel:
      resolvedTestType === "170b1Avi"
        ? "Schedule A Part II — IRC §170(b)(1)(A)(vi) (2% Excess Contributor Cap)"
        : "Schedule A Part III — IRC §509(a)(2) (Broadly Supported + 33.33% Investment Cap)",
    fiveYearGiftsGrantsCents,
    fiveYearExemptFunctionCents,
    fiveYearInvestmentAndUbiCents,
    fiveYearTotalSupportCents,
    twoPercentCapCents: capCents,
    donors: computedDonors,
    totalExcessDonorCents: totalExcess,
    uncappedPublicSupportCents,
    cappedPublicSupportCents,
    uncappedPublicSupportPct,
    actualPublicSupportPct,
    capDropPercentagePoints,
    investmentAndUbiPct,
    passesInvestmentTest509a2,
    status,
    statusLabel,
    broadPublicNeededFor3333Cents,
    broadPublicNeededFor4000Cents,
    cushionBeforeTippingCents,
  };
}

/**
 * 4. ASC 958 Net Assets Rollforward (Without Donor Restrictions vs. With Donor Restrictions)
 * Ties directly to Part IX Total Expenses with guaranteed $0.00 variance.
 */
export function calculateAsc958Rollforward(
  profile,
  grants,
  totalFunctionalExpensesCents
) {
  const safeGrants = Array.isArray(grants) ? grants : [];
  const computedGrants = safeGrants.map((g, idx) => {
    const beg = Math.max(0, Math.round(Number(g.beginningBalanceCents) || 0));
    const add = Math.max(0, Math.round(Number(g.newAdditionsCents) || 0));
    const rel = Math.max(
      0,
      Math.round(Number(g.releasesToUnrestrictedCents) || 0)
    );
    const available = beg + add;
    const overReleasedWarning = rel > available;
    const endingBalanceCents = available - rel;
    return {
      id: g.id || `grant-${idx + 1}`,
      fundName: g.fundName || `Restricted Fund ${idx + 1}`,
      restrictionType: g.restrictionType || "purpose",
      notes: g.notes || "",
      beginningBalanceCents: beg,
      newAdditionsCents: add,
      releasesToUnrestrictedCents: rel,
      endingBalanceCents,
      overReleasedWarning,
    };
  });

  const withBeg = computedGrants.reduce(
    (acc, g) => acc + g.beginningBalanceCents,
    0
  );
  const withAdd = computedGrants.reduce(
    (acc, g) => acc + g.newAdditionsCents,
    0
  );
  const withRel = computedGrants.reduce(
    (acc, g) => acc + g.releasesToUnrestrictedCents,
    0
  );
  const withNetChange = withAdd - withRel;
  const withEnd = withBeg + withNetChange;

  const withoutBeg = Math.round(
    Number(profile?.beginningUnrestrictedNetAssetsCents) || 0
  );
  const unrestrictedRev = Math.max(
    0,
    Math.round(Number(profile?.unrestrictedRevenueCents) || 0)
  );
  const totalExp = Math.max(0, Math.round(Number(totalFunctionalExpensesCents) || 0));
  const withoutNetChange = unrestrictedRev + withRel - totalExp;
  const withoutEnd = withoutBeg + withoutNetChange;

  const totalBeginning = withoutBeg + withBeg;
  const totalRevenueAndAdditions = unrestrictedRev + withAdd;
  const totalNetChange = totalRevenueAndAdditions - totalExp;
  const totalEnding = withoutEnd + withEnd;
  const tieOutVarianceCents = totalBeginning + totalNetChange - totalEnding;

  return {
    grants: computedGrants,
    withoutRestrictions: {
      beginningCents: withoutBeg,
      unrestrictedRevenueCents: unrestrictedRev,
      releasesFromRestrictionCents: withRel,
      totalExpensesCents: totalExp,
      netChangeCents: withoutNetChange,
      endingCents: withoutEnd,
    },
    withRestrictions: {
      beginningCents: withBeg,
      newAdditionsCents: withAdd,
      releasesToUnrestrictedCents: withRel,
      netChangeCents: withNetChange,
      endingCents: withEnd,
    },
    totalNetAssets: {
      beginningCents: totalBeginning,
      totalRevenueAndAdditionsCents: totalRevenueAndAdditions,
      totalExpensesCents: totalExp,
      netChangeCents: totalNetChange,
      endingCents: totalEnding,
      tieOutVarianceCents,
    },
    hasOverReleaseWarning: computedGrants.some((g) => g.overReleasedWarning),
  };
}

/**
 * 5. Form 990-T UBIT & IRC §512(a)(6) Siloing Calculator
 * Enforces strict silo non-netting: losses in Silo B CANNOT offset profits in Silo A.
 */
export function calculateUbitSiloing(silos) {
  const safeSilos = Array.isArray(silos) ? silos : [];
  const computedSilos = safeSilos.map((s, idx) => {
    const gross = Math.max(0, Math.round(Number(s.grossRevenueCents) || 0));
    const direct = Math.max(0, Math.round(Number(s.directExpensesCents) || 0));
    const overhead = Math.max(
      0,
      Math.round(Number(s.allocatedOverheadCents) || 0)
    );
    const priorNol = Math.max(
      0,
      Math.round(Number(s.priorYearSiloNolCents) || 0)
    );

    const totalExpensesCents = direct + overhead;
    const netBeforeNolCents = gross - totalExpensesCents;

    const base = {
      id: s.id || `silo-${idx + 1}`,
      naicsCode: String(s.naicsCode || "000000"),
      activityName: s.activityName || `UBIT Activity ${idx + 1}`,
      grossRevenueCents: gross,
      directExpensesCents: direct,
      allocatedOverheadCents: overhead,
      priorYearSiloNolCents: priorNol,
      totalExpensesCents,
      netBeforeNolCents,
    };

    if (netBeforeNolCents > 0) {
      // Post-2017 IRC §172(a)(2) 80% taxable income limit on silo-specific NOL
      const maxNolUsable = Math.round(netBeforeNolCents * 0.8);
      const nolAppliedCents = Math.min(priorNol, maxNolUsable);
      const siloTaxableIncomeCents = netBeforeNolCents - nolAppliedCents;
      const endingSiloNolCarryforwardCents = priorNol - nolAppliedCents;
      return {
        ...base,
        nolAppliedCents,
        siloTaxableIncomeCents,
        disallowedCrossSiloLossCents: 0,
        endingSiloNolCarryforwardCents,
      };
    }

    // Loss silo: strictly siloed under IRC §512(a)(6) — CANNOT offset other silos!
    const currentLoss = Math.abs(netBeforeNolCents);
    return {
      ...base,
      nolAppliedCents: 0,
      siloTaxableIncomeCents: 0,
      disallowedCrossSiloLossCents: currentLoss,
      endingSiloNolCarryforwardCents: priorNol + currentLoss,
    };
  });

  const totalGrossUbiCents = computedSilos.reduce(
    (acc, s) => acc + s.grossRevenueCents,
    0
  );
  const form990TRequired = totalGrossUbiCents >= UBIT_FILING_THRESHOLD_CENTS;

  const aggregatePositiveSiloIncomeCents = computedSilos.reduce(
    (acc, s) => acc + s.siloTaxableIncomeCents,
    0
  );
  const totalDisallowedCrossSiloLossesCents = computedSilos.reduce(
    (acc, s) => acc + s.disallowedCrossSiloLossCents,
    0
  );

  const specificDeductionCents =
    aggregatePositiveSiloIncomeCents > 0
      ? Math.min(UBIT_SPECIFIC_DEDUCTION_CENTS, aggregatePositiveSiloIncomeCents)
      : 0;

  const netTaxableUbiCents = Math.max(
    0,
    aggregatePositiveSiloIncomeCents - specificDeductionCents
  );
  const estimatedUbitTaxCents = Math.round(
    netTaxableUbiCents * CORPORATE_UBIT_RATE
  );

  // Naive (illegal post-2017) netted calculation to quantify the §512(a)(6) siloing cost
  const naiveAggregateNet = computedSilos.reduce(
    (acc, s) => acc + (s.netBeforeNolCents - s.nolAppliedCents),
    0
  );
  const naiveNettedTaxableCents = Math.max(
    0,
    naiveAggregateNet -
      (naiveAggregateNet > 0
        ? Math.min(UBIT_SPECIFIC_DEDUCTION_CENTS, naiveAggregateNet)
        : 0)
  );
  const naiveNettedTaxCents = Math.round(
    naiveNettedTaxableCents * CORPORATE_UBIT_RATE
  );
  const siloingTaxPenaltyCents = Math.max(
    0,
    estimatedUbitTaxCents - naiveNettedTaxCents
  );

  return {
    silos: computedSilos,
    totalGrossUbiCents,
    form990TRequired,
    aggregatePositiveSiloIncomeCents,
    totalDisallowedCrossSiloLossesCents,
    specificDeductionCents,
    netTaxableUbiCents,
    corporateTaxRatePct: 21,
    estimatedUbitTaxCents,
    naiveNettedTaxableCents,
    naiveNettedTaxCents,
    siloingTaxPenaltyCents,
  };
}

/**
 * Normalize a workspace JSON object (missing optional fields fall back cleanly).
 */
export function normalizeWorkspaceInput(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Input workspace must be a JSON object.");
  }
  const p = raw.profile || {};
  const profile = {
    orgName: String(p.orgName || "Unnamed 501(c)(3) Organization"),
    einMasked: String(p.einMasked || "XX-XXXXXXX"),
    taxYear: Number.isFinite(Number(p.taxYear)) ? Math.round(Number(p.taxYear)) : 2025,
    fiscalYearEndMonth: Number.isFinite(Number(p.fiscalYearEndMonth))
      ? Math.min(12, Math.max(1, Math.round(Number(p.fiscalYearEndMonth))))
      : 12,
    prior3YrAvgGrossReceiptsCents: Math.max(
      0,
      Math.round(Number(p.prior3YrAvgGrossReceiptsCents) || 0)
    ),
    currentGrossReceiptsCents: Math.max(
      0,
      Math.round(Number(p.currentGrossReceiptsCents) || 0)
    ),
    totalAssetsEndOfYearCents: Math.max(
      0,
      Math.round(Number(p.totalAssetsEndOfYearCents) || 0)
    ),
    unrestrictedLiquidAssetsCents: Math.max(
      0,
      Math.round(Number(p.unrestrictedLiquidAssetsCents) || 0)
    ),
    totalContributedRevenueCents: Math.max(
      0,
      Math.round(Number(p.totalContributedRevenueCents) || 0)
    ),
    unrestrictedRevenueCents: Math.max(
      0,
      Math.round(Number(p.unrestrictedRevenueCents) || 0)
    ),
    beginningUnrestrictedNetAssetsCents: Math.round(
      Number(p.beginningUnrestrictedNetAssetsCents) || 0
    ),
    publicSupportTestType:
      p.publicSupportTestType === "509a2" ? "509a2" : "170b1Avi",
    daysLateFiled: Math.max(0, Math.round(Number(p.daysLateFiled) || 0)),
    hasForm8868Extension: Boolean(p.hasForm8868Extension),
  };

  return {
    id: raw.id || "custom",
    name: raw.name || profile.orgName,
    profile,
    expenses: Array.isArray(raw.expenses) ? raw.expenses : [],
    scheduleAYears: Array.isArray(raw.scheduleAYears) ? raw.scheduleAYears : [],
    majorDonors: Array.isArray(raw.majorDonors) ? raw.majorDonors : [],
    restrictedGrants: Array.isArray(raw.restrictedGrants)
      ? raw.restrictedGrants
      : [],
    ubitSilos: Array.isArray(raw.ubitSilos) ? raw.ubitSilos : [],
  };
}

/**
 * Run all 5 Nonprofit990Sheet compliance engines in one deterministic pass.
 */
export function runFullAnalysis(rawWorkspace) {
  const workspace = normalizeWorkspaceInput(rawWorkspace);
  const filingTier = calculateFilingTierAndDeadlines(workspace.profile);
  const functionalExpenses = calculateFunctionalExpenses(
    workspace.expenses,
    workspace.profile
  );
  const scheduleA = calculateScheduleAPublicSupport(
    workspace.scheduleAYears,
    workspace.majorDonors,
    workspace.profile.publicSupportTestType
  );
  const asc958 = calculateAsc958Rollforward(
    workspace.profile,
    workspace.restrictedGrants,
    functionalExpenses.totalExpensesCents
  );
  const ubit = calculateUbitSiloing(workspace.ubitSilos);

  return {
    profile: workspace.profile,
    filingTier,
    functionalExpenses,
    scheduleA,
    asc958,
    ubit,
  };
}
