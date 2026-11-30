import {
  formatCurrencyCents,
  formatExactCurrencyCents,
  formatPercent,
} from "./engine.mjs";

function csvCell(val) {
  const s = val === null || val === undefined ? "" : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(","));
  }
  return lines.join("\n");
}

function centsToDollarNumber(cents) {
  return (Number(cents || 0) / 100).toFixed(2);
}

export function formatTierMarkdown(profile, filingTier) {
  const lines = [
    `## 1. IRS Form 990 Filing Tier, Deadlines & IRC §6652(c) Penalties`,
    ``,
    `- **Organization:** ${profile.orgName} (\`${profile.einMasked}\`) | **Tax Year:** ${profile.taxYear}`,
    `- **Required Filing Tier:** **${filingTier.tierLabel}** (\`${filingTier.tier}\`)`,
    `- **Qualification Basis:** ${filingTier.reason}`,
    `- **Fiscal Year End:** ${filingTier.fiscalYearEndLabel} | **Original Due Date:** ${filingTier.originalDueDateLabel} | **Form 8868 Extended Due Date (+6 mo):** ${filingTier.extendedDueDateLabel}`,
    `- **IRC §6652(c) Late Penalty Tier:** ${filingTier.isLargeOrgPenaltyTier ? "Large Org (> $1.2M receipts)" : "Small/Medium Org (<= $1.2M receipts)"} — **${formatExactCurrencyCents(filingTier.dailyPenaltyCents)}/day** (Cap: **${formatExactCurrencyCents(filingTier.maxPenaltyCapCents)}**) | Days Late: \`${profile.daysLateFiled}\` → Estimated Penalty: **${formatExactCurrencyCents(filingTier.estimatedLatePenaltyCents)}**`,
    `- **Auto-Revocation Rule:** ${filingTier.autoRevocationWarning}`,
  ];
  return lines.join("\n");
}

export function formatPartIXMarkdown(functionalExpenses) {
  const f = functionalExpenses;
  const lines = [
    `## 2. Form 990 Part IX Functional Expense Allocation & Watchdog Ratios`,
    ``,
    `- **Grand Total Expenses:** **${formatExactCurrencyCents(f.totalExpensesCents)}** | **Tie-Out Drift:** **${formatExactCurrencyCents(f.tieOutVarianceCents)}** (${f.tieOutVarianceCents === 0 ? "VERIFIED" : "VARIANCE"})`,
    `- **Functional Split:** Program **${formatPercent(f.programRatioPct, 1)}** (${formatExactCurrencyCents(f.totalProgramCents)}) | M&G **${formatPercent(f.mgRatioPct, 1)}** (${formatExactCurrencyCents(f.totalMgCents)}) | Fundraising **${formatPercent(f.fundraisingRatioPct, 1)}** (${formatExactCurrencyCents(f.totalFundraisingCents)})`,
    `- **Watchdog Gauges:** Charity Navigator Program Ratio **${f.charityNavigatorGrade}** (>= 75% Strong) | Cost to Raise $1: **$${f.costToRaiseOneDollar.toFixed(2)}** (${f.fundraisingEfficiencyGrade}) | Liquid Operating Reserve: **${f.workingCapitalReserveMonths.toFixed(1)} months** (${f.reserveGrade})`,
    ``,
    `| Part IX Line | Description | Total (Col A) | Program (Col B) | M&G (Col C) | Fundraising (Col D) | Drift |`,
    `| --- | --- | ---: | ---: | ---: | ---: | ---: |`,
  ];

  for (const row of f.lines) {
    lines.push(
      `| ${row.partIXLine} | ${row.label} | ${formatExactCurrencyCents(row.totalCents)} | ${formatExactCurrencyCents(row.programCents)} (${formatPercent(row.normalizedProgramPct, 1)}) | ${formatExactCurrencyCents(row.mgCents)} (${formatPercent(row.normalizedMgPct, 1)}) | ${formatExactCurrencyCents(row.fundraisingCents)} (${formatPercent(row.normalizedFundraisingPct, 1)}) | ${formatExactCurrencyCents(row.lineTieOutVarianceCents)} |`
    );
  }
  lines.push(
    `| **Line 25** | **Total Functional Expenses** | **${formatExactCurrencyCents(f.totalExpensesCents)}** | **${formatExactCurrencyCents(f.totalProgramCents)} (${formatPercent(f.programRatioPct, 1)})** | **${formatExactCurrencyCents(f.totalMgCents)} (${formatPercent(f.mgRatioPct, 1)})** | **${formatExactCurrencyCents(f.totalFundraisingCents)} (${formatPercent(f.fundraisingRatioPct, 1)})** | **${formatExactCurrencyCents(f.tieOutVarianceCents)}** |`
  );
  return lines.join("\n");
}

export function formatScheduleAMarkdown(scheduleA) {
  const s = scheduleA;
  const lines = [
    `## 3. Schedule A 5-Year Public Support Test`,
    ``,
    `- **Statutory Test:** ${s.testLabel}`,
    `- **Compliance Status:** **${s.status}** — ${s.statusLabel}`,
    `- **5-Year Total Support (Denominator):** **${formatExactCurrencyCents(s.fiveYearTotalSupportCents)}** | **2% Excess Donor Threshold:** **${formatExactCurrencyCents(s.twoPercentCapCents)}**`,
    `- **Public Support Ratio:** Uncapped **${formatPercent(s.uncappedPublicSupportPct, 2)}** → **Actual Capped ${formatPercent(s.actualPublicSupportPct, 2)}** (Cap Impact: **-${s.capDropPercentagePoints.toFixed(2)} pts**, Disallowed Excess: **${formatExactCurrencyCents(s.totalExcessDonorCents)}**)`,
    `- **Investment + Net UBI Share:** **${formatPercent(s.investmentAndUbiPct, 2)}** (${s.testType === "170b1Avi" ? "N/A for Part II — 33.33% cap applies only to Part III §509(a)(2)" : s.passesInvestmentTest509a2 ? "PASSES <= 33.33% §509(a)(2) cap" : "FAILS > 33.33% §509(a)(2) cap"})`,
    `- **Tipping & Fundraising Solver:** Broad Public Gifts Needed for 33.33%: **${formatCurrencyCents(s.broadPublicNeededFor3333Cents)}** | Needed for 40.0% Safe Buffer: **${formatCurrencyCents(s.broadPublicNeededFor4000Cents)}** | Major-Donor Cushion Before Tipping: **${formatCurrencyCents(s.cushionBeforeTippingCents)}**`,
  ];

  if (s.donors.length > 0) {
    lines.push(
      ``,
      `| Major Donor / Funder | Type | 5-Yr Contributions | 2% Cap | Countable | Excess Disallowed |`,
      `| --- | --- | ---: | ---: | ---: | ---: |`
    );
    for (const d of s.donors) {
      lines.push(
        `| ${d.label} | ${d.isPublicCharityOrGovt ? "Public Charity / Govt (Exempt)" : "Private / Individual (Capped)"} | ${formatExactCurrencyCents(d.fiveYearTotalCents)} | ${formatExactCurrencyCents(d.twoPercentCapCents)} | ${formatExactCurrencyCents(d.countableCents)} | ${formatExactCurrencyCents(d.excessDisallowedCents)} |`
      );
    }
  }

  return lines.join("\n");
}

export function formatAsc958Markdown(asc958) {
  const u = asc958.withoutRestrictions;
  const r = asc958.withRestrictions;
  const t = asc958.totalNetAssets;

  const lines = [
    `## 4. ASC 958 Net Assets Rollforward (Without vs. With Donor Restrictions)`,
    ``,
    `- **Total Net Assets Tie-Out:** Beginning **${formatExactCurrencyCents(t.beginningCents)}** + Revenue/Additions **${formatExactCurrencyCents(t.totalRevenueAndAdditionsCents)}** - Part IX Expenses **${formatExactCurrencyCents(t.totalExpensesCents)}** = Ending **${formatExactCurrencyCents(t.endingCents)}** | **Tie-Out Drift:** **${formatExactCurrencyCents(t.tieOutVarianceCents)}** (${t.tieOutVarianceCents === 0 ? "VERIFIED" : "VARIANCE"})`,
    `- **Over-Release Check:** ${asc958.hasOverReleaseWarning ? "WARNING — One or more restricted funds released more than Beginning + New Additions" : "CLEAN — No negative restricted fund balances"}`,
    ``,
    `| Net Assets Component | Without Donor Restrictions | With Donor Restrictions | Total Net Assets |`,
    `| --- | ---: | ---: | ---: |`,
    `| Beginning Net Assets | ${formatExactCurrencyCents(u.beginningCents)} | ${formatExactCurrencyCents(r.beginningCents)} | ${formatExactCurrencyCents(t.beginningCents)} |`,
    `| Unrestricted Revenue / Restricted Additions | ${formatExactCurrencyCents(u.unrestrictedRevenueCents)} | ${formatExactCurrencyCents(r.newAdditionsCents)} | ${formatExactCurrencyCents(t.totalRevenueAndAdditionsCents)} |`,
    `| Net Assets Released from Restrictions | +${formatExactCurrencyCents(u.releasesFromRestrictionCents)} | -${formatExactCurrencyCents(r.releasesToUnrestrictedCents)} | $0.00 |`,
    `| Less: Total Functional Expenses (Part IX) | -${formatExactCurrencyCents(u.totalExpensesCents)} | $0.00 | -${formatExactCurrencyCents(t.totalExpensesCents)} |`,
    `| **Net Change in Net Assets** | **${formatExactCurrencyCents(u.netChangeCents)}** | **${formatExactCurrencyCents(r.netChangeCents)}** | **${formatExactCurrencyCents(t.netChangeCents)}** |`,
    `| **Ending Net Assets** | **${formatExactCurrencyCents(u.endingCents)}** | **${formatExactCurrencyCents(r.endingCents)}** | **${formatExactCurrencyCents(t.endingCents)}** |`,
  ];

  if (asc958.grants.length > 0) {
    lines.push(
      ``,
      `| Restricted Grant / Fund | Type | Beginning | Additions | Released | Ending | Status |`,
      `| --- | --- | ---: | ---: | ---: | ---: | --- |`
    );
    for (const g of asc958.grants) {
      lines.push(
        `| ${g.fundName} | ${g.restrictionType} | ${formatExactCurrencyCents(g.beginningBalanceCents)} | ${formatExactCurrencyCents(g.newAdditionsCents)} | ${formatExactCurrencyCents(g.releasesToUnrestrictedCents)} | ${formatExactCurrencyCents(g.endingBalanceCents)} | ${g.overReleasedWarning ? "OVER-RELEASE" : "OK"} |`
      );
    }
  }

  return lines.join("\n");
}

export function formatUbitMarkdown(ubit) {
  const lines = [
    `## 5. Form 990-T UBIT & IRC §512(a)(6) NAICS Siloing`,
    ``,
    `- **Form 990-T Required (>= $1,000 Gross UBI):** **${ubit.form990TRequired ? "YES" : "NO"}** (Total Gross UBI: **${formatExactCurrencyCents(ubit.totalGrossUbiCents)}**)`,
    `- **Positive Silo Income:** **${formatExactCurrencyCents(ubit.aggregatePositiveSiloIncomeCents)}** | **Disallowed Cross-Silo Losses:** **${formatExactCurrencyCents(ubit.totalDisallowedCrossSiloLossesCents)}** | **§512(b)(12) Deduction:** **${formatExactCurrencyCents(ubit.specificDeductionCents)}**`,
    `- **Net Taxable UBI:** **${formatExactCurrencyCents(ubit.netTaxableUbiCents)}** @ **${ubit.corporateTaxRatePct}%** → **Estimated UBIT Tax:** **${formatExactCurrencyCents(ubit.estimatedUbitTaxCents)}**`,
    `- **IRC §512(a)(6) Siloing Surcharge vs. Naive Netting:** Naive Netted Tax **${formatExactCurrencyCents(ubit.naiveNettedTaxCents)}** → **Siloing Surcharge: +${formatExactCurrencyCents(ubit.siloingTaxPenaltyCents)}**`,
  ];

  if (ubit.silos.length > 0) {
    lines.push(
      ``,
      `| NAICS | Unrelated Activity | Gross Rev | Expenses | Net Before NOL | NOL Applied (<=80%) | Silo Taxable | Trapped Loss | Ending Silo NOL |`,
      `| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |`
    );
    for (const s of ubit.silos) {
      lines.push(
        `| \`${s.naicsCode}\` | ${s.activityName} | ${formatExactCurrencyCents(s.grossRevenueCents)} | ${formatExactCurrencyCents(s.totalExpensesCents)} | ${formatExactCurrencyCents(s.netBeforeNolCents)} | ${formatExactCurrencyCents(s.nolAppliedCents)} | ${formatExactCurrencyCents(s.siloTaxableIncomeCents)} | ${formatExactCurrencyCents(s.disallowedCrossSiloLossCents)} | ${formatExactCurrencyCents(s.endingSiloNolCarryforwardCents)} |`
      );
    }
  } else {
    lines.push(``, `_No unrelated business income (UBI) silos reported._`);
  }

  return lines.join("\n");
}

export function formatFullMarkdown(analysis) {
  const { profile, filingTier, functionalExpenses, scheduleA, asc958, ubit } =
    analysis;
  return [
    `# IRS Form 990, Schedule A, ASC 958 & UBIT Compliance Report — ${profile.orgName}`,
    ``,
    formatTierMarkdown(profile, filingTier),
    ``,
    formatPartIXMarkdown(functionalExpenses),
    ``,
    formatScheduleAMarkdown(scheduleA),
    ``,
    formatAsc958Markdown(asc958),
    ``,
    formatUbitMarkdown(ubit),
    ``,
    `> *Offline computational reference only — not CPA, tax, audit, or legal advice. Interactive browser-local workbench: https://form990.hanzilla.co*`,
  ].join("\n");
}

export function formatPartIXCsv(functionalExpenses) {
  const headers = [
    "part_ix_line",
    "label",
    "allocation_basis",
    "total_usd",
    "program_usd",
    "program_pct",
    "mg_usd",
    "mg_pct",
    "fundraising_usd",
    "fundraising_pct",
    "tie_out_drift_usd",
  ];
  const rows = functionalExpenses.lines.map((l) => [
    l.partIXLine,
    l.label,
    l.allocationBasis,
    centsToDollarNumber(l.totalCents),
    centsToDollarNumber(l.programCents),
    l.normalizedProgramPct.toFixed(2),
    centsToDollarNumber(l.mgCents),
    l.normalizedMgPct.toFixed(2),
    centsToDollarNumber(l.fundraisingCents),
    l.normalizedFundraisingPct.toFixed(2),
    centsToDollarNumber(l.lineTieOutVarianceCents),
  ]);
  rows.push([
    "Line 25",
    "Total Functional Expenses",
    "TOTAL",
    centsToDollarNumber(functionalExpenses.totalExpensesCents),
    centsToDollarNumber(functionalExpenses.totalProgramCents),
    functionalExpenses.programRatioPct.toFixed(2),
    centsToDollarNumber(functionalExpenses.totalMgCents),
    functionalExpenses.mgRatioPct.toFixed(2),
    centsToDollarNumber(functionalExpenses.totalFundraisingCents),
    functionalExpenses.fundraisingRatioPct.toFixed(2),
    centsToDollarNumber(functionalExpenses.tieOutVarianceCents),
  ]);
  return toCsv(headers, rows);
}

export function formatScheduleACsv(scheduleA) {
  const headers = [
    "donor_id",
    "donor_label",
    "public_charity_or_govt",
    "five_year_total_usd",
    "two_percent_cap_usd",
    "countable_usd",
    "excess_disallowed_usd",
  ];
  const rows = scheduleA.donors.map((d) => [
    d.id,
    d.label,
    d.isPublicCharityOrGovt ? "true" : "false",
    centsToDollarNumber(d.fiveYearTotalCents),
    centsToDollarNumber(d.twoPercentCapCents),
    centsToDollarNumber(d.countableCents),
    centsToDollarNumber(d.excessDisallowedCents),
  ]);
  rows.push([
    "SUMMARY",
    `${scheduleA.testType} (${scheduleA.status})`,
    "N/A",
    centsToDollarNumber(scheduleA.fiveYearTotalSupportCents),
    centsToDollarNumber(scheduleA.twoPercentCapCents),
    centsToDollarNumber(scheduleA.cappedPublicSupportCents),
    centsToDollarNumber(scheduleA.totalExcessDonorCents),
  ]);
  return toCsv(headers, rows);
}

export function formatAsc958Csv(asc958) {
  const headers = [
    "fund_id",
    "fund_name",
    "restriction_type",
    "beginning_usd",
    "additions_usd",
    "releases_usd",
    "ending_usd",
    "over_released_warning",
  ];
  const rows = asc958.grants.map((g) => [
    g.id,
    g.fundName,
    g.restrictionType,
    centsToDollarNumber(g.beginningBalanceCents),
    centsToDollarNumber(g.newAdditionsCents),
    centsToDollarNumber(g.releasesToUnrestrictedCents),
    centsToDollarNumber(g.endingBalanceCents),
    g.overReleasedWarning ? "true" : "false",
  ]);
  rows.push([
    "TOTAL_WITH_RESTRICTIONS",
    "Total Net Assets With Donor Restrictions",
    "summary",
    centsToDollarNumber(asc958.withRestrictions.beginningCents),
    centsToDollarNumber(asc958.withRestrictions.newAdditionsCents),
    centsToDollarNumber(asc958.withRestrictions.releasesToUnrestrictedCents),
    centsToDollarNumber(asc958.withRestrictions.endingCents),
    asc958.hasOverReleaseWarning ? "true" : "false",
  ]);
  rows.push([
    "TOTAL_WITHOUT_RESTRICTIONS",
    "Total Net Assets Without Donor Restrictions",
    "summary",
    centsToDollarNumber(asc958.withoutRestrictions.beginningCents),
    centsToDollarNumber(asc958.withoutRestrictions.unrestrictedRevenueCents),
    centsToDollarNumber(asc958.withoutRestrictions.releasesFromRestrictionCents),
    centsToDollarNumber(asc958.withoutRestrictions.endingCents),
    "false",
  ]);
  rows.push([
    "TOTAL_NET_ASSETS",
    "Grand Total Net Assets (Drift = $0.00)",
    "summary",
    centsToDollarNumber(asc958.totalNetAssets.beginningCents),
    centsToDollarNumber(asc958.totalNetAssets.totalRevenueAndAdditionsCents),
    "0.00",
    centsToDollarNumber(asc958.totalNetAssets.endingCents),
    "false",
  ]);
  return toCsv(headers, rows);
}

export function formatUbitCsv(ubit) {
  const headers = [
    "naics_code",
    "activity_name",
    "gross_revenue_usd",
    "total_expenses_usd",
    "net_before_nol_usd",
    "nol_applied_usd",
    "silo_taxable_income_usd",
    "disallowed_cross_silo_loss_usd",
    "ending_silo_nol_carryforward_usd",
  ];
  const rows = ubit.silos.map((s) => [
    s.naicsCode,
    s.activityName,
    centsToDollarNumber(s.grossRevenueCents),
    centsToDollarNumber(s.totalExpensesCents),
    centsToDollarNumber(s.netBeforeNolCents),
    centsToDollarNumber(s.nolAppliedCents),
    centsToDollarNumber(s.siloTaxableIncomeCents),
    centsToDollarNumber(s.disallowedCrossSiloLossCents),
    centsToDollarNumber(s.endingSiloNolCarryforwardCents),
  ]);
  rows.push([
    "TOTAL",
    `Form 990-T Required: ${ubit.form990TRequired ? "YES" : "NO"} | Tax @ 21%: $${centsToDollarNumber(ubit.estimatedUbitTaxCents)} | Siloing Surcharge: $${centsToDollarNumber(ubit.siloingTaxPenaltyCents)}`,
    centsToDollarNumber(ubit.totalGrossUbiCents),
    "",
    "",
    "",
    centsToDollarNumber(ubit.netTaxableUbiCents),
    centsToDollarNumber(ubit.totalDisallowedCrossSiloLossesCents),
    "",
  ]);
  return toCsv(headers, rows);
}

export function formatTierCsv(profile, filingTier) {
  const headers = ["metric", "value"];
  const rows = [
    ["org_name", profile.orgName],
    ["ein_masked", profile.einMasked],
    ["tax_year", profile.taxYear],
    ["filing_tier", filingTier.tier],
    ["filing_tier_label", filingTier.tierLabel],
    ["fiscal_year_end", filingTier.fiscalYearEndLabel],
    ["original_due_date", filingTier.originalDueDateLabel],
    ["form_8868_extended_due_date", filingTier.extendedDueDateLabel],
    ["large_org_penalty_tier", filingTier.isLargeOrgPenaltyTier ? "true" : "false"],
    ["daily_penalty_usd", centsToDollarNumber(filingTier.dailyPenaltyCents)],
    ["max_penalty_cap_usd", centsToDollarNumber(filingTier.maxPenaltyCapCents)],
    ["days_late_filed", profile.daysLateFiled],
    ["estimated_late_penalty_usd", centsToDollarNumber(filingTier.estimatedLatePenaltyCents)],
  ];
  return toCsv(headers, rows);
}

export function formatFullSummaryCsv(analysis) {
  const { profile, filingTier, functionalExpenses, scheduleA, asc958, ubit } =
    analysis;
  const headers = ["section", "metric", "value", "notes"];
  const rows = [
    ["filing_tier", "org_name", profile.orgName, profile.einMasked],
    ["filing_tier", "required_form", filingTier.tier, filingTier.tierLabel],
    ["filing_tier", "original_due_date", filingTier.originalDueDateLabel, `FYE ${filingTier.fiscalYearEndLabel}`],
    ["filing_tier", "form_8868_extended_due_date", filingTier.extendedDueDateLabel, "+6 months automatic extension"],
    ["filing_tier", "daily_late_penalty_usd", centsToDollarNumber(filingTier.dailyPenaltyCents), `Cap $${centsToDollarNumber(filingTier.maxPenaltyCapCents)}`],
    ["filing_tier", "estimated_late_penalty_usd", centsToDollarNumber(filingTier.estimatedLatePenaltyCents), `${profile.daysLateFiled} days late`],
    ["part_ix", "total_expenses_usd", centsToDollarNumber(functionalExpenses.totalExpensesCents), `Drift $${centsToDollarNumber(functionalExpenses.tieOutVarianceCents)}`],
    ["part_ix", "program_expenses_usd", centsToDollarNumber(functionalExpenses.totalProgramCents), `${functionalExpenses.programRatioPct.toFixed(2)}% (${functionalExpenses.charityNavigatorGrade})`],
    ["part_ix", "mg_expenses_usd", centsToDollarNumber(functionalExpenses.totalMgCents), `${functionalExpenses.mgRatioPct.toFixed(2)}%`],
    ["part_ix", "fundraising_expenses_usd", centsToDollarNumber(functionalExpenses.totalFundraisingCents), `${functionalExpenses.fundraisingRatioPct.toFixed(2)}%`],
    ["part_ix", "cost_to_raise_1_usd", functionalExpenses.costToRaiseOneDollar.toFixed(4), functionalExpenses.fundraisingEfficiencyGrade],
    ["part_ix", "working_capital_reserve_months", functionalExpenses.workingCapitalReserveMonths.toFixed(2), functionalExpenses.reserveGrade],
    ["schedule_a", "test_type", scheduleA.testType, scheduleA.status],
    ["schedule_a", "five_year_total_support_usd", centsToDollarNumber(scheduleA.fiveYearTotalSupportCents), `2% cap $${centsToDollarNumber(scheduleA.twoPercentCapCents)}`],
    ["schedule_a", "uncapped_public_support_pct", scheduleA.uncappedPublicSupportPct.toFixed(2), "Before 2% excess cap"],
    ["schedule_a", "actual_public_support_pct", scheduleA.actualPublicSupportPct.toFixed(2), `Excess disallowed $${centsToDollarNumber(scheduleA.totalExcessDonorCents)}`],
    ["schedule_a", "investment_and_ubi_pct", scheduleA.investmentAndUbiPct.toFixed(2), scheduleA.testType === "170b1Avi" ? "N/A (Part II test)" : scheduleA.passesInvestmentTest509a2 ? "PASS <= 33.33%" : "FAIL > 33.33%"],
    ["schedule_a", "broad_public_needed_for_33_33_usd", centsToDollarNumber(scheduleA.broadPublicNeededFor3333Cents), "Grassroots tipping solver"],
    ["schedule_a", "broad_public_needed_for_40_0_usd", centsToDollarNumber(scheduleA.broadPublicNeededFor4000Cents), "Safe buffer solver"],
    ["schedule_a", "cushion_before_tipping_usd", centsToDollarNumber(scheduleA.cushionBeforeTippingCents), "Max excess major donor before <33.33%"],
    ["asc_958", "ending_without_restrictions_usd", centsToDollarNumber(asc958.withoutRestrictions.endingCents), `Net change $${centsToDollarNumber(asc958.withoutRestrictions.netChangeCents)}`],
    ["asc_958", "ending_with_restrictions_usd", centsToDollarNumber(asc958.withRestrictions.endingCents), `Releases $${centsToDollarNumber(asc958.withRestrictions.releasesToUnrestrictedCents)}`],
    ["asc_958", "ending_total_net_assets_usd", centsToDollarNumber(asc958.totalNetAssets.endingCents), `Drift $${centsToDollarNumber(asc958.totalNetAssets.tieOutVarianceCents)}`],
    ["ubit_512a6", "form_990t_required", ubit.form990TRequired ? "true" : "false", `Gross UBI $${centsToDollarNumber(ubit.totalGrossUbiCents)}`],
    ["ubit_512a6", "aggregate_positive_silo_income_usd", centsToDollarNumber(ubit.aggregatePositiveSiloIncomeCents), `Trapped cross-silo losses $${centsToDollarNumber(ubit.totalDisallowedCrossSiloLossesCents)}`],
    ["ubit_512a6", "net_taxable_ubi_usd", centsToDollarNumber(ubit.netTaxableUbiCents), `Specific deduction $${centsToDollarNumber(ubit.specificDeductionCents)}`],
    ["ubit_512a6", "estimated_ubit_tax_usd", centsToDollarNumber(ubit.estimatedUbitTaxCents), "21% corporate rate"],
    ["ubit_512a6", "siloing_tax_surcharge_usd", centsToDollarNumber(ubit.siloingTaxPenaltyCents), `vs. naive netted tax $${centsToDollarNumber(ubit.naiveNettedTaxCents)}`],
  ];
  return toCsv(headers, rows);
}
