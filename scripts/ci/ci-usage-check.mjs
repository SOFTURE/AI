// @ts-check
// The weekly CI minutes check (issue #2187): `ci-usage-check.yml` runs it on the latest report of
// `ci-usage-self.yml` (the `ci-usage-report` artifact of @softure-ai/ci-usage). It writes the report and the verdict
// to the job summary and says whether the week is a finding: above the minutes limit, any Ubicloud minute, or a
// report that is missing, unreadable or stale. A partial report is a finding only when its counted minutes are
// already above the limit.
//
// Usage: node scripts/ci/ci-usage-check.mjs --report <ci-usage.json> --out <finding.md>
// Limits from the environment: MAX_MINUTES (9000), MAX_UBICLOUD_MINUTES (0), MAX_REPORT_AGE_DAYS (3).
// Written to $GITHUB_OUTPUT: `finding=true|false`; to $GITHUB_STEP_SUMMARY: the verdict and the report's Markdown.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const DEFAULT_LIMITS = /** @type {const} */ ({ maxMinutes: 9000, maxUbicloudMinutes: 0, maxReportAgeDays: 3 });
export const FINDING_LABEL = "ci-usage-finding";
const DAY_MS = 86_400_000;

/**
 * @typedef {{ maxMinutes: number, maxUbicloudMinutes: number, maxReportAgeDays: number }} Limits
 * @typedef {{ name: string, minutes: number, runs: number }} WorkflowUsage
 * @typedef {{
 *   generatedAt: Date,
 *   days: number,
 *   partial: boolean,
 *   minutes: number,
 *   runs: number,
 *   ubicloudMinutes: number,
 *   workflows: WorkflowUsage[],
 * }} UsageReport
 * @typedef {{ ok: true, report: UsageReport } | { ok: false, error: string }} ReadResult
 */

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
function asRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (value)
    : {};
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * Reads the fields the check needs from a ci-usage.json report (schemaVersion 1); anything else is an error value.
 * @param {unknown} value the parsed JSON
 * @returns {ReadResult}
 */
export function readUsageReport(value) {
  const report = asRecord(value);
  if (report.schemaVersion !== 1) return { ok: false, error: `unknown report schemaVersion ${JSON.stringify(report.schemaVersion)}` };
  const generatedAt = new Date(typeof report.generatedAt === "string" ? report.generatedAt : Number.NaN);
  if (Number.isNaN(generatedAt.getTime())) return { ok: false, error: "the report has no valid generatedAt" };
  const period = asRecord(report.period);
  const totals = asRecord(report.totals);
  const ubicloud = asRecord(asRecord(totals.byProvider).ubicloud);
  if (!isCount(period.days) || !isCount(totals.minutes) || !isCount(totals.runs) || !isCount(ubicloud.minutes)) {
    return { ok: false, error: "the report lacks period.days, totals.minutes, totals.runs or totals.byProvider.ubicloud.minutes" };
  }
  const repositories = Array.isArray(report.repositories) ? report.repositories : [];
  /** @type {Map<string, WorkflowUsage>} */
  const workflows = new Map();
  for (const repository of repositories) {
    const listed = asRecord(repository).byWorkflow;
    for (const item of Array.isArray(listed) ? listed : []) {
      const workflow = asRecord(item);
      if (typeof workflow.name !== "string" || !isCount(workflow.minutes) || !isCount(workflow.runs)) continue;
      const known = workflows.get(workflow.name) ?? { name: workflow.name, minutes: 0, runs: 0 };
      workflows.set(workflow.name, { name: workflow.name, minutes: known.minutes + workflow.minutes, runs: known.runs + workflow.runs });
    }
  }
  return {
    ok: true,
    report: {
      generatedAt,
      days: period.days,
      partial: report.partial === true,
      minutes: totals.minutes,
      runs: totals.runs,
      ubicloudMinutes: ubicloud.minutes,
      workflows: [...workflows.values()].sort((a, b) => b.minutes - a.minutes),
    },
  };
}

/**
 * @param {string} name
 * @param {string | undefined} value
 * @param {number} fallback
 * @returns {number | string} the limit, or an error message
 */
function readLimit(name, value, fallback) {
  if (value === undefined || value.trim() === "") return fallback;
  const limit = Number(value.trim());
  return Number.isInteger(limit) && limit >= 0 ? limit : `${name} must be a whole number of 0 or more, not "${value}"`;
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ ok: true, limits: Limits } | { ok: false, error: string }}
 */
export function readLimits(env) {
  const maxMinutes = readLimit("MAX_MINUTES", env.MAX_MINUTES, DEFAULT_LIMITS.maxMinutes);
  const maxUbicloudMinutes = readLimit("MAX_UBICLOUD_MINUTES", env.MAX_UBICLOUD_MINUTES, DEFAULT_LIMITS.maxUbicloudMinutes);
  const maxReportAgeDays = readLimit("MAX_REPORT_AGE_DAYS", env.MAX_REPORT_AGE_DAYS, DEFAULT_LIMITS.maxReportAgeDays);
  const error = [maxMinutes, maxUbicloudMinutes, maxReportAgeDays].find((value) => typeof value === "string");
  if (typeof error === "string") return { ok: false, error };
  return { ok: true, limits: { maxMinutes: Number(maxMinutes), maxUbicloudMinutes: Number(maxUbicloudMinutes), maxReportAgeDays: Number(maxReportAgeDays) } };
}

/**
 * The minutes of the report scaled to seven days, so a report over another period is held to the weekly limit.
 * @param {UsageReport} report
 * @returns {number}
 */
export function getWeeklyMinutes(report) {
  return report.days === 7 || report.days === 0 ? report.minutes : Math.round((report.minutes * 7) / report.days);
}

/**
 * What makes this week a finding; an empty list means none.
 * @param {ReadResult} read the report, or why it could not be read
 * @param {Limits} limits
 * @param {Date} now
 * @returns {string[]}
 */
export function findUsageFindings(read, limits, now) {
  if (!read.ok) return [`No usable CI usage report: ${read.error}.`];
  const { report } = read;
  /** @type {string[]} */
  const findings = [];
  const ageDays = (now.getTime() - report.generatedAt.getTime()) / DAY_MS;
  if (ageDays > limits.maxReportAgeDays) {
    findings.push(`The latest report is ${ageDays.toFixed(1)} days old (limit ${String(limits.maxReportAgeDays)}): ci-usage-self.yml has not reported since ${report.generatedAt.toISOString()}.`);
  }
  const weekly = getWeeklyMinutes(report);
  if (weekly > limits.maxMinutes) {
    const counted = report.partial ? " (a partial report: the real number is higher)" : "";
    findings.push(`${String(weekly)} minutes a week is above the limit of ${String(limits.maxMinutes)}${counted}.`);
  }
  if (report.ubicloudMinutes > limits.maxUbicloudMinutes) {
    findings.push(`${String(report.ubicloudMinutes)} Ubicloud minutes is above the limit of ${String(limits.maxUbicloudMinutes)}: Ubicloud bills them.`);
  }
  return findings;
}

/**
 * The job summary and the issue text: the verdict, the limits and the heaviest workflows.
 * @param {{ read: ReadResult, limits: Limits, findings: string[], runUrl?: string }} options
 * @returns {string}
 */
export function formatCheckSummary({ read, limits, findings, runUrl }) {
  const lines = ["## CI usage check", ""];
  lines.push(findings.length === 0 ? "Verdict: within the limits." : "Verdict: **finding**.");
  lines.push("");
  for (const finding of findings) lines.push(`- ${finding}`);
  if (findings.length > 0) lines.push("");
  lines.push(`Limits: ${String(limits.maxMinutes)} minutes a week, ${String(limits.maxUbicloudMinutes)} Ubicloud minutes, a report at most ${String(limits.maxReportAgeDays)} days old.`);
  if (read.ok) {
    const { report } = read;
    lines.push(`Report: ${String(report.minutes)} minutes, ${String(report.runs)} runs over ${String(report.days)} days (${String(getWeeklyMinutes(report))} a week), generated ${report.generatedAt.toISOString()}${report.partial ? ", partial" : ""}.`);
    lines.push("", "| Workflow | Runs | Minutes |", "| --- | --- | --- |");
    for (const workflow of report.workflows.slice(0, 10)) lines.push(`| ${workflow.name} | ${String(workflow.runs)} | ${String(workflow.minutes)} |`);
  }
  if (runUrl !== undefined) lines.push("", `Run: ${runUrl}`);
  return `${lines.join("\n")}\n`;
}

/**
 * @param {string} path
 * @returns {ReadResult}
 */
function readReportFile(path) {
  if (!existsSync(path)) return { ok: false, error: `${path} not found (no ci-usage-report artifact of ci-usage-self.yml)` };
  try {
    return readUsageReport(JSON.parse(readFileSync(path, "utf8")));
  } catch (error) {
    return { ok: false, error: `${path} is not JSON (${error instanceof Error ? error.message : String(error)})` };
  }
}

/**
 * @param {string[]} argv
 * @param {NodeJS.ProcessEnv} env
 * @returns {number} the exit code
 */
export function runCheck(argv, env) {
  const { values } = parseArgs({ args: argv, options: { report: { type: "string" }, out: { type: "string" } } });
  if (values.report === undefined || values.out === undefined) {
    process.stderr.write("Usage: node scripts/ci/ci-usage-check.mjs --report <ci-usage.json> --out <finding.md>\n");
    return 2;
  }
  const limits = readLimits(env);
  if (!limits.ok) {
    process.stderr.write(`${limits.error}\n`);
    return 2;
  }
  const read = readReportFile(values.report);
  const findings = findUsageFindings(read, limits.limits, new Date());
  const runUrl = env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : undefined;
  const summary = formatCheckSummary({ read, limits: limits.limits, findings, runUrl });
  writeFileSync(values.out, summary);
  process.stdout.write(summary);
  for (const finding of findings) process.stdout.write(`::warning::${finding}\n`);
  if (env.GITHUB_STEP_SUMMARY) {
    const markdown = join(dirname(values.report), "ci-usage.md");
    appendFileSync(env.GITHUB_STEP_SUMMARY, summary + (existsSync(markdown) ? `\n${readFileSync(markdown, "utf8")}` : ""));
  }
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `finding=${String(findings.length > 0)}\n`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = runCheck(process.argv.slice(2), process.env);
