# form990-nonprofit-schedule-a-cli

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-339933.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-brightgreen.svg)](package.json)
[![Tests: 38 Passing](https://img.shields.io/badge/Tests-38%20passing-brightgreen.svg)](test/engine.test.mjs)

A zero-dependency, 100% offline Node.js CLI & ESM library (`form990`) for 501(c)(3) finance directors, nonprofit controllers, board treasurers, and tax preparers modeling **IRS Form 990 / 990-EZ / 990-N filing tiers**, **Part IX Functional Expense Allocation**, **Schedule A 5-Year Public Support Testing**, **ASC 958 Net Assets Rollforwards**, and **IRC §512(a)(6) NAICS UBIT Siloing** — with **zero donor lists, Schedule B contributor data, payroll splits, or grant schedules ever leaving your machine**:

1. **IRS Form 990-N / 990-EZ / Full Form 990 Tier, Deadlines & IRC §6652(c) Penalties (`tier`):** Evaluates both gross receipts (`$50K` 3-yr avg / `$200K`) and end-of-year total assets (`$500K`), calculates exact statutory due dates (+5 months) and **Form 8868** automatic 6-month extensions (+11 months, including leap-year Feb 29 fiscal year ends), computes **IRC §6652(c)** late filing penalties (`$20/day` small org capped at `min($12,000, 5% gross receipts)` vs. `$120/day` large org `> $1.2M` capped at `$60,000`), and flags the **IRC §6033(j)** 3-year automatic revocation rule.
2. **Form 990 Part IX Functional Expense Allocation (`part9`):** Deterministic integer-cent allocation across **Program Services (Col B)**, **Management & General (Col C)**, and **Fundraising (Col D)** with guaranteed **`$0.00` penny tie-out** per row and grand total (absorbing `±$0.01` rounding residuals into the largest weighted bucket), **Charity Navigator `>= 75%` Program Ratio** gauge (`STRONG` / `WATCH` / `BELOW_BENCHMARK`), **Cost to Raise `$1`** fundraising efficiency, and **Working Capital Reserve Months**.
3. **Schedule A 5-Year Public Support Test (`schedule-a`):**
   - **Part II — IRC §170(b)(1)(A)(vi):** Automatic **2% Excess Contributor Cap** (exempting 501(c)(3) public charities & government units), exact **broad public fundraising tipping solver** (grassroots dollars needed to clear `33.33%` statutory pass and `40.0%` safe buffer), major-donor tipping cushion, and **10%–33.32% Facts & Circumstances** danger-zone detection.
   - **Part III — IRC §509(a)(2):** Dual **`>= 33.33%` public support** (including exempt-function revenue, fully excluding substantial contributors `> 2%` and `> $5,000`) AND **`<= 33.33%` gross investment income + net UBI** ceiling.
4. **ASC 958 Net Assets Rollforward (`asc958`):** Reconciles **Without Donor Restrictions** and **With Donor Restrictions** (purpose, time, endowment) directly against Part IX Total Expenses with guaranteed **`$0.00` variance** and over-release warnings.
5. **IRC §512(a)(6) NAICS UBIT Siloing (`ubit`):** Enforces post-2017 strict silo non-netting across separate NAICS trades/businesses (`$1,000` Form 990-T filing threshold, **80% IRC §172(a)(2)** silo-specific NOL cap, `$1,000` **§512(b)(12)** specific deduction, **21%** flat corporate tax rate) and quantifies the exact **siloing tax surcharge vs. naive netting**.

> **Prefer an interactive browser-local Form 990, Part IX, Schedule A & UBIT workbench with live 2% donor-cap sliders, watchdog gauges, Excel (`.xlsx`) audit workpapers, and board PDF packets (zero donor or grant data uploaded to any server)?**
> Use **[Nonprofit990Sheet (`https://form990.hanzilla.co`)](https://form990.hanzilla.co)** · Explore the full offline B2B finance toolkit at **[tools.hanzilla.co (`https://tools.hanzilla.co`)](https://tools.hanzilla.co)**.

## Quickstart

Requires Node.js `>= 18.0.0` (zero runtime dependencies — no `npm install` needed).

```bash
# 1. Run full 5-module demo report (Harborlight Community Youth Foundation $1.45M 501(c)(3))
node bin/cli.mjs --demo
node bin/cli.mjs --demo --json
node bin/cli.mjs --demo --csv

# 2. Run on your own nonprofit JSON workspace
node bin/cli.mjs --input samples/youth-501c3-default.json
node bin/cli.mjs --input samples/museum-ubit-509a2.json --json

# 3. Run focused compliance modules (tier | part9 | schedule-a | asc958 | ubit)
node bin/cli.mjs part9 --input samples/youth-501c3-default.json --csv
node bin/cli.mjs schedule-a --input samples/major-donor-tipping-alert.json
node bin/cli.mjs ubit --input samples/museum-ubit-509a2.json --csv

# 4. Stress-test late penalties or Part II vs. Part III Schedule A status
node bin/cli.mjs --demo --days-late 45 --json
node bin/cli.mjs --demo --test-type 509a2

# 5. CI / Board Compliance Guardrails (exit code 2 on trigger)
node bin/cli.mjs schedule-a --input samples/major-donor-tipping-alert.json --fail-on-tipping
node bin/cli.mjs --demo --fail-on-program-below 75 --fail-on-over-release

# 6. Export starter JSON template to customize locally
node bin/cli.mjs sample --preset youth-501c3-default > my-nonprofit.json
node bin/cli.mjs --help
```

## Verified Example Output (`node bin/cli.mjs --demo`)

```markdown
# IRS Form 990, Schedule A, ASC 958 & UBIT Compliance Report — Harborlight Community Youth Foundation

## 1. IRS Form 990 Filing Tier, Deadlines & IRC §6652(c) Penalties

- **Organization:** Harborlight Community Youth Foundation (`XX-XXX4821`) | **Tax Year:** 2025
- **Required Filing Tier:** **Full IRS Form 990** (`990`)
- **Qualification Basis:** Gross receipts >= $200,000 AND total assets >= $500,000 — Full Form 990 with Part IX Functional Expenses is mandatory.
- **Fiscal Year End:** December 31, 2025 | **Original Due Date:** May 15, 2026 | **Form 8868 Extended Due Date (+6 mo):** November 15, 2026
- **IRC §6652(c) Late Penalty Tier:** Large Org (> $1.2M receipts) — **$120.00/day** (Cap: **$60,000.00**) | Days Late: `0` → Estimated Penalty: **$0.00**
- **Auto-Revocation Rule:** IRC §6033(j): Failing to file Form 990, 990-EZ, or 990-N for 3 consecutive tax years causes automatic revocation of 501(c)(3) tax-exempt status.

## 2. Form 990 Part IX Functional Expense Allocation & Watchdog Ratios

- **Grand Total Expenses:** **$1,450,000.00** | **Tie-Out Drift:** **$0.00** (VERIFIED)
- **Functional Split:** Program **81.4%** ($1,180,300.00) | M&G **11.5%** ($167,400.00) | Fundraising **7.1%** ($102,300.00)
- **Watchdog Gauges:** Charity Navigator Program Ratio **STRONG** (>= 75% Strong) | Cost to Raise $1: **$0.10** (EXCELLENT) | Liquid Operating Reserve: **4.5 months** (ADEQUATE)

| Part IX Line | Description | Total (Col A) | Program (Col B) | M&G (Col C) | Fundraising (Col D) | Drift |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Lines 1-3 | Youth Scholarships & Partner Mini-Grants | $215,000.00 | $215,000.00 (100.0%) | $0.00 (0.0%) | $0.00 (0.0%) | $0.00 |
| Lines 5-10 | Salaries, Employee Benefits & Payroll Taxes (FTE Time Study) | $740,000.00 | $610,500.00 (82.5%) | $85,100.00 (11.5%) | $44,400.00 (6.0%) | $0.00 |
| Line 16 | Youth Center Occupancy, Rent & Utilities (Sq. Footage) | $165,000.00 | $138,600.00 (84.0%) | $19,800.00 (12.0%) | $6,600.00 (4.0%) | $0.00 |
| Line 11 | Audit CPA, Legal & Grant Compliance Fees | $58,000.00 | $8,700.00 (15.0%) | $43,500.00 (75.0%) | $5,800.00 (10.0%) | $0.00 |
| Lines 12-14 | IT, Cloud CRM, Donor Database & Office Operations | $62,000.00 | $34,100.00 (55.0%) | $12,400.00 (20.0%) | $15,500.00 (25.0%) | $0.00 |
| Line 22 | Depreciation (STEM Lab Equipment & Vehicles) | $44,000.00 | $37,400.00 (85.0%) | $6,600.00 (15.0%) | $0.00 (0.0%) | $0.00 |
| Line 24a | After-School Curriculum, Meals & Field Trips | $136,000.00 | $136,000.00 (100.0%) | $0.00 (0.0%) | $0.00 (0.0%) | $0.00 |
| Line 24b | Annual Gala & Donor Cultivation Direct Costs | $30,000.00 | $0.00 (0.0%) | $0.00 (0.0%) | $30,000.00 (100.0%) | $0.00 |
| **Line 25** | **Total Functional Expenses** | **$1,450,000.00** | **$1,180,300.00 (81.4%)** | **$167,400.00 (11.5%)** | **$102,300.00 (7.1%)** | **$0.00** |

## 3. Schedule A 5-Year Public Support Test

- **Statutory Test:** Schedule A Part II — IRC §170(b)(1)(A)(vi) (2% Excess Contributor Cap)
- **Compliance Status:** **WARNING_NEAR_CLIFF** — Passes 33.33% — Thin Cushion Warning (Near Tipping Cliff)
- **5-Year Total Support (Denominator):** **$1,655,000.00** | **2% Excess Donor Threshold:** **$33,100.00**
- **Public Support Ratio:** Uncapped **62.00%** → **Actual Capped 36.81%** (Cap Impact: **-25.19 pts**, Disallowed Excess: **$416,900.00**)
- **Investment + Net UBI Share:** **35.71%** (N/A for Part II — 33.33% cap applies only to Part III §509(a)(2))
- **Tipping & Fundraising Solver:** Broad Public Gifts Needed for 33.33%: **$0** | Needed for 40.0% Safe Buffer: **$85,162** | Major-Donor Cushion Before Tipping: **$172,600**

## 4. ASC 958 Net Assets Rollforward (Without vs. With Donor Restrictions)

- **Total Net Assets Tie-Out:** Beginning **$970,000.00** + Revenue/Additions **$1,450,000.00** - Part IX Expenses **$1,450,000.00** = Ending **$970,000.00** | **Tie-Out Drift:** **$0.00** (VERIFIED)
- **Over-Release Check:** CLEAN — No negative restricted fund balances

## 5. Form 990-T UBIT & IRC §512(a)(6) NAICS Siloing

- **Form 990-T Required (>= $1,000 Gross UBI):** **YES** (Total Gross UBI: **$82,000.00**)
- **Positive Silo Income:** **$24,000.00** | **Disallowed Cross-Silo Losses:** **$13,000.00** | **§512(b)(12) Deduction:** **$1,000.00**
- **Net Taxable UBI:** **$23,000.00** @ **21%** → **Estimated UBIT Tax:** **$4,830.00**
- **IRC §512(a)(6) Siloing Surcharge vs. Naive Netting:** Naive Netted Tax **$2,100.00** → **Siloing Surcharge: +$2,730.00**
```

## Programmatic Library API

```js
import fs from "node:fs";
import {
  calculateAsc958Rollforward,
  calculateFilingTierAndDeadlines,
  calculateFunctionalExpenses,
  calculateScheduleAPublicSupport,
  calculateUbitSiloing,
  runFullAnalysis,
} from "./src/engine.mjs";

const raw = JSON.parse(
  fs.readFileSync("samples/youth-501c3-default.json", "utf8")
);
const result = runFullAnalysis(raw);

console.log({
  filingTier: result.filingTier.tier, // "990"
  programRatioPct: Number(result.functionalExpenses.programRatioPct.toFixed(1)), // 81.4
  partIXDriftCents: result.functionalExpenses.tieOutVarianceCents, // 0
  scheduleAActualPct: Number(result.scheduleA.actualPublicSupportPct.toFixed(2)), // 36.81
  scheduleAStatus: result.scheduleA.status, // "WARNING_NEAR_CLIFF"
  asc958DriftCents: result.asc958.totalNetAssets.tieOutVarianceCents, // 0
  ubitTaxCents: result.ubit.estimatedUbitTaxCents, // 483000 ($4,830.00)
  siloingSurchargeCents: result.ubit.siloingTaxPenaltyCents, // 273000 ($2,730.00)
});
```

## Important Non-CPA, Non-Tax & Non-Legal Disclaimer

`form990-nonprofit-schedule-a-cli` is an **offline mathematical compliance calculation and planning utility** — it is **not** a CPA firm, enrolled agent, tax preparer, independent auditor, or legal advisor, and its output does **not** constitute tax, accounting, audit, or legal advice.

- IRS Form 990, Schedule A, Schedule B, Form 990-T, and ASC 958 reporting involve fact-specific rules including **unusual grant exclusions** (Treas. Reg. §1.170A-9(f)(6)(ii)), **SOP 98-2 (ASC 958-720)** joint-cost documentation, **IRC §509(a)(3)** supporting organization rules, **IRC §514** debt-financed property formulas, **2-digit NAICS** UBIT aggregation elections (Treas. Reg. §1.512(a)-6), pre-2018 vs. post-2017 NOL ordering, and state charitable solicitation registrations.
- Always reconcile CLI outputs with your general ledger, audited financial statements, and a qualified nonprofit CPA or exempt-organizations tax attorney before filing any return with the IRS or state regulators.
- All records in `samples/` and built-in presets are 100% synthetic fictional test data.

## Running Tests

```bash
npm test
# or
node --test
```

## Related Tools

- **[Nonprofit990Sheet Web Workbench (`https://form990.hanzilla.co`)](https://form990.hanzilla.co)** — Interactive 100% browser-local Form 990 Part IX, Schedule A Public Support, ASC 958 Net Assets & UBIT Siloing workbench with Excel (`.xlsx`) and PDF exports.
- **[Hanzilla Offline Finance & Dev Tools (`https://tools.hanzilla.co`)](https://tools.hanzilla.co)** — Full directory of zero-upload local-first financial & compliance utilities.

## License

MIT — see [LICENSE](LICENSE).
