import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  DEFAULT_LIMITS,
  FINDING_LABEL,
  findUsageFindings,
  formatCheckSummary,
  getWeeklyMinutes,
  readLimits,
  readUsageReport,
} from "../../scripts/ci/ci-usage-check.mjs";
import { REPO_ROOT } from "./repo-files.js";

// The weekly CI minutes check (issue #2187): a week above the limit, any Ubicloud minute or a missing or stale report
// is a finding; the workflow runs weekly and on demand on the smallest runner and installs nothing.

const NOW = new Date("2027-01-05T07:30:00Z");

function buildReport(overrides: { minutes?: number; days?: number; ubicloud?: number; partial?: boolean; generatedAt?: string } = {}): unknown {
  return {
    schemaVersion: 1,
    generatedAt: overrides.generatedAt ?? "2027-01-04T15:14:00Z",
    period: { from: "2026-12-28T06:35:00Z", to: "2027-01-04T06:35:00Z", days: overrides.days ?? 7 },
    partial: overrides.partial ?? false,
    totals: {
      minutes: overrides.minutes ?? 4790,
      runs: 756,
      byProvider: { "github-hosted": { minutes: 4790 }, ubicloud: { minutes: overrides.ubicloud ?? 0 }, "self-hosted": { minutes: 0 } },
    },
    repositories: [
      {
        repository: "SOFTURE/AI",
        byWorkflow: [
          { name: "e2e", runs: 106, minutes: 1147 },
          { name: "ci", runs: 108, minutes: 4429 },
        ],
      },
    ],
  };
}

function check(report: unknown, limits = DEFAULT_LIMITS): string[] {
  return findUsageFindings(readUsageReport(report), limits, NOW);
}

describe("readUsageReport", () => {
  it("reads the totals and the workflows, heaviest first", () => {
    const read = readUsageReport(buildReport());
    expect(read.ok && read.report.minutes).toBe(4790);
    expect(read.ok && read.report.workflows.map((workflow) => workflow.name)).toEqual(["ci", "e2e"]);
  });

  it("refuses another schema version and missing totals", () => {
    expect(readUsageReport({ schemaVersion: 2 })).toEqual({ ok: false, error: "unknown report schemaVersion 2" });
    expect(readUsageReport({ ...(buildReport() as object), totals: {} }).ok).toBe(false);
    expect(readUsageReport(null).ok).toBe(false);
  });
});

describe("findUsageFindings", () => {
  it("finds nothing in a week within the limits", () => {
    expect(check(buildReport())).toEqual([]);
  });

  it("flags a week above the minutes limit, exactly at the limit is fine", () => {
    expect(check(buildReport({ minutes: 5700 }))).toEqual([]);
    expect(check(buildReport({ minutes: 5701 }))).toEqual(["5701 minutes a week is above the limit of 5700."]);
  });

  it("holds a report over another period to the weekly limit", () => {
    const read = readUsageReport(buildReport({ minutes: 1400, days: 1 }));
    expect(read.ok && getWeeklyMinutes(read.report)).toBe(9800);
    expect(check(buildReport({ minutes: 1400, days: 1 }))).toEqual(["9800 minutes a week is above the limit of 5700."]);
  });

  it("flags any Ubicloud minute with the default limit", () => {
    expect(check(buildReport({ ubicloud: 1 }))).toEqual(["1 Ubicloud minutes is above the limit of 0: Ubicloud bills them."]);
  });

  it("flags a partial report only when its counted minutes are already above the limit", () => {
    expect(check(buildReport({ partial: true }))).toEqual([]);
    expect(check(buildReport({ partial: true, minutes: 9500 }))).toEqual(["9500 minutes a week is above the limit of 5700 (a partial report: the real number is higher)."]);
  });

  it("flags a stale report and a missing one", () => {
    expect(check(buildReport({ generatedAt: "2026-12-31T06:00:00Z" }))[0]).toMatch(/^The latest report is 5\.1 days old \(limit 3\)/);
    expect(findUsageFindings({ ok: false, error: "ci-usage.json not found" }, DEFAULT_LIMITS, NOW)).toEqual(["No usable CI usage report: ci-usage.json not found."]);
  });
});

describe("readLimits", () => {
  it("uses the defaults for empty values and reads whole numbers", () => {
    expect(readLimits({ MAX_MINUTES: "" })).toEqual({ ok: true, limits: DEFAULT_LIMITS });
    expect(readLimits({ MAX_MINUTES: " 5000 ", MAX_UBICLOUD_MINUTES: "60", MAX_REPORT_AGE_DAYS: "8" })).toEqual({
      ok: true,
      limits: { maxMinutes: 5000, maxUbicloudMinutes: 60, maxReportAgeDays: 8 },
    });
  });

  it("refuses a limit that is not a whole number", () => {
    expect(readLimits({ MAX_MINUTES: "9k" })).toEqual({ ok: false, error: 'MAX_MINUTES must be a whole number of 0 or more, not "9k"' });
    expect(readLimits({ MAX_REPORT_AGE_DAYS: "-1" }).ok).toBe(false);
  });
});

describe("formatCheckSummary", () => {
  it("states the verdict, the limits and the workflows", () => {
    const read = readUsageReport(buildReport({ minutes: 9500 }));
    const summary = formatCheckSummary({ read, limits: DEFAULT_LIMITS, findings: findUsageFindings(read, DEFAULT_LIMITS, NOW), runUrl: "https://github.com/SOFTURE/AI/actions/runs/1" });
    expect(summary).toContain("Verdict: **finding**.");
    expect(summary).toContain("- 9500 minutes a week is above the limit of 5700.");
    expect(summary).toContain("| ci | 108 | 4429 |");
    expect(summary).toContain("Run: https://github.com/SOFTURE/AI/actions/runs/1");
  });

  it("says when the week is within the limits", () => {
    const read = readUsageReport(buildReport());
    expect(formatCheckSummary({ read, limits: DEFAULT_LIMITS, findings: [] })).toContain("Verdict: within the limits.");
  });
});

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}

interface Workflow {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs: Record<string, { "runs-on"?: string; "timeout-minutes"?: number; permissions?: Record<string, string>; steps?: Step[] }>;
}

describe("ci-usage-check.yml", () => {
  const workflow = parse(readFileSync(join(REPO_ROOT, ".github/workflows/ci-usage-check.yml"), "utf8")) as Workflow;
  const job = workflow.jobs.check;
  const steps = job?.steps ?? [];

  it("runs weekly and on demand only, the day after the weekly report of ci-usage-self.yml", () => {
    expect(Object.keys(workflow.on).sort()).toEqual(["schedule", "workflow_dispatch"]);
    expect(workflow.on.schedule).toEqual([{ cron: "30 7 * * 2" }]);
  });

  it("is one short job on the smallest runner with least permissions", () => {
    expect(Object.keys(workflow.jobs)).toEqual(["check"]);
    expect(job?.["runs-on"]).toBe("ubuntu-slim");
    expect(job?.["timeout-minutes"]).toBeLessThanOrEqual(5);
    expect(workflow.permissions).toEqual({});
    expect(job?.permissions).toEqual({ contents: "read", actions: "read", issues: "write" });
  });

  it("checks out only its script and installs nothing", () => {
    expect(steps[0]?.with).toEqual({ "sparse-checkout": "scripts/ci" });
    for (const step of steps) {
      expect(step.uses === undefined || step.uses.startsWith("actions/checkout@")).toBe(true);
      expect(step.run ?? "").not.toMatch(/\bnpm\b|\bnpx\b|apt-get/);
    }
  });

  it("reads the report of ci-usage-self.yml and reports under its own label", () => {
    const script = steps.map((step) => step.run ?? "").join("\n");
    expect(script).toContain("actions/workflows/ci-usage-self.yml/runs?status=success");
    expect(script).toContain("--name ci-usage-report");
    expect(steps.find((step) => step.env?.LABEL !== undefined)?.env?.LABEL).toBe(FINDING_LABEL);
  });
});
