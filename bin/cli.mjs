#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  NONPROFIT_PRESETS,
  getPresetById,
  normalizeWorkspaceInput,
  runFullAnalysis,
} from "../src/engine.mjs";
import {
  formatAsc958Csv,
  formatAsc958Markdown,
  formatFullMarkdown,
  formatFullSummaryCsv,
  formatPartIXCsv,
  formatPartIXMarkdown,
  formatScheduleACsv,
  formatScheduleAMarkdown,
  formatTierCsv,
  formatTierMarkdown,
  formatUbitCsv,
  formatUbitMarkdown,
} from "../src/formatters.mjs";

const VERSION = "1.0.0";

const VALID_COMMANDS = new Set([
  "analyze",
  "tier",
  "part9",
  "schedule-a",
  "asc958",
  "ubit",
  "sample",
]);

function printHelp() {
  console.log(`form990 v${VERSION}
Zero-dependency, 100% offline Node.js CLI for IRS Form 990 / 990-EZ / 990-N
filing tiers & IRC §6652(c) late penalties, Part IX Functional Expense
Allocation ($0.00 penny tie-out & Charity Navigator ratios), Schedule A 5-Year
Public Support Test (Part II §170(b)(1)(A)(vi) 2% Excess Donor Cap + Tipping
Solver & Part III §509(a)(2)), ASC 958 Net Assets Rollforward, and IRC §512(a)(6)
NAICS UBIT Siloing.

USAGE:
  form990 --demo [options]
  form990 --input <file.json> [options]
  form990 <command> [file.json] [options]

COMMANDS (default: analyze):
  analyze [file.json]     Full 5-module Form 990 compliance report (default)
  tier [file.json]        IRS Form 990-N / 990-EZ / 990 tier, Form 8868 deadlines
                          & IRC §6652(c) late penalties
  part9 [file.json]       Form 990 Part IX Functional Expense Allocation ($0.00
                          tie-out), Program Ratio, Cost-to-Raise $1 & Reserve
  schedule-a [file.json]  Schedule A 5-Year Public Support Test (Part II 2% cap
                          + grassroots tipping solver / Part III §509(a)(2))
  asc958 [file.json]      ASC 958 Net Assets With/Without Donor Restrictions
                          rollforward ($0.00 tie-out)
  ubit [file.json]        Form 990-T IRC §512(a)(6) NAICS UBIT Siloing (80% NOL
                          cap, $1,000 deduction, 21% tax & siloing surcharge)
  sample                  Output a built-in synthetic 501(c)(3) JSON preset

INPUT & PRESET OPTIONS:
  --demo                  Run against the built-in synthetic demo nonprofit
  -i, --input <file.json> Load nonprofit compliance JSON workspace from disk
  --preset <id>           Select built-in preset (with --demo or sample):
                          youth-501c3-default (default), small-990ez-charity,
                          major-donor-tipping-alert, museum-ubit-509a2

OUTPUT OPTIONS:
  --json                  Output structured JSON (alias for --format json)
  --csv                   Output CSV table (alias for --format csv)
  --format <fmt>          Output format: markdown (default), json, csv
  --section <name>        Limit output to: all (default), tier, part9,
                          schedule-a, asc958, ubit
  -o, --output <path>     Write output to file instead of stdout

SCENARIO OVERRIDES:
  --days-late <n>         Override daysLateFiled for IRC §6652(c) penalty check
  --test-type <type>      Override Schedule A test: 170b1Avi (Part II) or 509a2 (Part III)

CI / COMPLIANCE GUARDRAILS (exit code 2 on trigger):
  --fail-on-tipping             Exit 2 if Schedule A is in DANGER or FAIL tipping zone
  --fail-on-program-below <pct> Exit 2 if Part IX Program Ratio falls below <pct> (e.g. 75)
  --fail-on-over-release        Exit 2 if any ASC 958 restricted fund is over-released

GENERAL OPTIONS:
  -h, --help              Show help
  -v, --version           Show version

EXAMPLES:
  form990 --demo
  form990 --demo --json
  form990 --demo --csv
  form990 --input samples/youth-501c3-default.json
  form990 schedule-a --input samples/major-donor-tipping-alert.json --fail-on-tipping
  form990 ubit --demo --preset museum-ubit-509a2 --csv
  form990 sample --preset youth-501c3-default > my-nonprofit.json

Interactive browser-local workbench (100% offline): https://form990.hanzilla.co
Full offline B2B finance toolkit: https://tools.hanzilla.co`);
}

function parseFlags(argv) {
  const flags = {};
  const positionals = [];
  const booleanKeys = new Set([
    "help",
    "version",
    "demo",
    "json",
    "csv",
    "fail-on-tipping",
    "fail-on-over-release",
  ]);

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      flags.help = true;
    } else if (token === "-v" || token === "--version") {
      flags.version = true;
    } else if (token === "-o" || token === "--output") {
      flags.output = argv[++i];
    } else if (token === "-i" || token === "--input") {
      flags.input = argv[++i];
    } else if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const rawVal = token.slice(eqIdx + 1);
        flags[key] = booleanKeys.has(key)
          ? ["true", "1", "yes"].includes(rawVal.toLowerCase())
          : rawVal;
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (booleanKeys.has(key)) {
          if (
            next !== undefined &&
            ["true", "false", "1", "0", "yes", "no"].includes(
              next.toLowerCase()
            )
          ) {
            flags[key] = ["true", "1", "yes"].includes(next.toLowerCase());
            i += 1;
          } else {
            flags[key] = true;
          }
        } else if (next === undefined || next.startsWith("-")) {
          flags[key] = true;
        } else {
          flags[key] = next;
          i += 1;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

function resolveFormat(flags) {
  if (flags.json) return "json";
  if (flags.csv) return "csv";
  const fmt = String(flags.format || "markdown").toLowerCase();
  if (fmt === "md") return "markdown";
  if (!["markdown", "json", "csv"].includes(fmt)) {
    throw new Error(
      `Unsupported --format "${flags.format}". Expected markdown, json, or csv.`
    );
  }
  return fmt;
}

function parseFiniteFlag(flags, key) {
  if (flags[key] === undefined) return undefined;
  const n = Number(flags[key]);
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid numeric value for --${key}: "${flags[key]}"`);
  }
  return n;
}

function validatePresetId(presetId) {
  const validIds = NONPROFIT_PRESETS.map((p) => p.id);
  if (presetId && !validIds.includes(presetId)) {
    throw new Error(
      `Unknown --preset "${presetId}". Valid presets: ${validIds.join(", ")}`
    );
  }
  return presetId || "youth-501c3-default";
}

function loadWorkspace(fileArg, flags) {
  let raw;
  const resolvedInput = fileArg || flags.input;
  if (resolvedInput) {
    const abs = path.resolve(process.cwd(), resolvedInput);
    if (!fs.existsSync(abs)) {
      throw new Error(`Input file not found: ${abs}`);
    }
    raw = JSON.parse(fs.readFileSync(abs, "utf8"));
  } else {
    const presetId = validatePresetId(flags.preset);
    raw = getPresetById(presetId);
  }

  const ws = normalizeWorkspaceInput(raw);

  const daysLate = parseFiniteFlag(flags, "days-late");
  if (daysLate !== undefined) {
    ws.profile.daysLateFiled = Math.max(0, Math.round(daysLate));
  }

  if (flags["test-type"] !== undefined) {
    const tt = String(flags["test-type"]);
    if (tt !== "170b1Avi" && tt !== "509a2") {
      throw new Error(
        `Invalid --test-type "${tt}". Expected "170b1Avi" or "509a2".`
      );
    }
    ws.profile.publicSupportTestType = tt;
  }

  return ws;
}

function emitOutput(content, outputPath) {
  if (outputPath) {
    const abs = path.resolve(process.cwd(), outputPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(
      abs,
      content.endsWith("\n") ? content : `${content}\n`,
      "utf8"
    );
    console.error(`Wrote output to ${abs}`);
  } else {
    process.stdout.write(content.endsWith("\n") ? content : `${content}\n`);
  }
}

function main() {
  const { flags, positionals } = parseFlags(process.argv.slice(2));

  if (flags.version) {
    console.log(VERSION);
    return;
  }

  if (
    flags.help ||
    (positionals.length === 0 && !flags.demo && !flags.input && !flags.preset)
  ) {
    printHelp();
    return;
  }

  let command = "analyze";
  let fileArg;

  if (positionals.length > 0) {
    const first = positionals[0].toLowerCase();
    if (VALID_COMMANDS.has(first)) {
      command = first;
      fileArg = positionals[1];
    } else if (
      first.endsWith(".json") ||
      fs.existsSync(path.resolve(process.cwd(), positionals[0]))
    ) {
      command = "analyze";
      fileArg = positionals[0];
    } else {
      throw new Error(
        `Unknown command "${positionals[0]}". Run "form990 --help" for usage.`
      );
    }
  }

  if (command === "sample") {
    const presetId = validatePresetId(flags.preset);
    const preset = getPresetById(presetId);
    emitOutput(JSON.stringify(preset, null, 2), flags.output);
    return;
  }

  const section = String(
    flags.section || (command === "analyze" ? "all" : command)
  ).toLowerCase();

  if (
    !["all", "tier", "part9", "schedule-a", "asc958", "ubit"].includes(section)
  ) {
    throw new Error(
      `Unsupported --section "${section}". Expected all, tier, part9, schedule-a, asc958, or ubit.`
    );
  }

  const format = resolveFormat(flags);
  const ws = loadWorkspace(fileArg, flags);
  const analysis = runFullAnalysis(ws);

  let output = "";

  if (section === "all") {
    if (format === "json") {
      output = JSON.stringify(analysis, null, 2);
    } else if (format === "csv") {
      output = formatFullSummaryCsv(analysis);
    } else {
      output = formatFullMarkdown(analysis);
    }
  } else if (section === "tier") {
    if (format === "json") {
      output = JSON.stringify(
        { profile: analysis.profile, filingTier: analysis.filingTier },
        null,
        2
      );
    } else if (format === "csv") {
      output = formatTierCsv(analysis.profile, analysis.filingTier);
    } else {
      output = formatTierMarkdown(analysis.profile, analysis.filingTier);
    }
  } else if (section === "part9") {
    if (format === "json") {
      output = JSON.stringify(
        {
          orgName: analysis.profile.orgName,
          functionalExpenses: analysis.functionalExpenses,
        },
        null,
        2
      );
    } else if (format === "csv") {
      output = formatPartIXCsv(analysis.functionalExpenses);
    } else {
      output = formatPartIXMarkdown(analysis.functionalExpenses);
    }
  } else if (section === "schedule-a") {
    if (format === "json") {
      output = JSON.stringify(
        {
          orgName: analysis.profile.orgName,
          scheduleA: analysis.scheduleA,
        },
        null,
        2
      );
    } else if (format === "csv") {
      output = formatScheduleACsv(analysis.scheduleA);
    } else {
      output = formatScheduleAMarkdown(analysis.scheduleA);
    }
  } else if (section === "asc958") {
    if (format === "json") {
      output = JSON.stringify(
        {
          orgName: analysis.profile.orgName,
          asc958: analysis.asc958,
        },
        null,
        2
      );
    } else if (format === "csv") {
      output = formatAsc958Csv(analysis.asc958);
    } else {
      output = formatAsc958Markdown(analysis.asc958);
    }
  } else if (section === "ubit") {
    if (format === "json") {
      output = JSON.stringify(
        {
          orgName: analysis.profile.orgName,
          ubit: analysis.ubit,
        },
        null,
        2
      );
    } else if (format === "csv") {
      output = formatUbitCsv(analysis.ubit);
    } else {
      output = formatUbitMarkdown(analysis.ubit);
    }
  }

  emitOutput(output, flags.output);

  // CI / Compliance Guardrails (exit code 2 on trigger)
  const minProgramPct = parseFiniteFlag(flags, "fail-on-program-below");
  if (
    flags["fail-on-tipping"] &&
    (analysis.scheduleA.status === "DANGER_FACTS_AND_CIRCUMSTANCES" ||
      analysis.scheduleA.status === "FAIL_PRIVATE_FOUNDATION_TIPPING")
  ) {
    process.exitCode = 2;
  } else if (
    minProgramPct !== undefined &&
    analysis.functionalExpenses.programRatioPct < minProgramPct
  ) {
    process.exitCode = 2;
  } else if (
    flags["fail-on-over-release"] &&
    analysis.asc958.hasOverReleaseWarning
  ) {
    process.exitCode = 2;
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
