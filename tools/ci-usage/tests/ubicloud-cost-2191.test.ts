import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommand, type CommandContext } from "../src/cli/command.js";
import { DEFAULT_PRICES } from "../src/prices.js";
import { buildReport, renderMarkdown, type CiUsageReport } from "../src/report.js";
import { buildUbicloudMonth, getMonthStart, getUbicloudInvoice } from "../src/ubicloud.js";
import { getJobMinutes, summarizeUsage } from "../src/usage.js";
import { createFakeGithub, makeApiJob, makeRun, type FakeRoute } from "./fake-github.js";
import { makeJob } from "./fixtures.js";

const UBICLOUD = ["ubicloud-standard-2"];
const PROJECT = "pjkkmx0f2vke4h36nk9cm8v8q0";
const INVOICE = {
  status: "current",
  begin_time: "2026-11-01T00:00:00Z",
  end_time: "2026-11-18T06:00:00Z",
  subtotal: 5.02,
  discount: 0,
  credit: 2.5,
  tax: 0,
  total: 2.52,
  charge_currency: "USD",
  charge_amount_cents: 252,
  projected_total: 7.1,
  items: [
    { resource_id: "a", resource_name: "Daily Usage 2026-11-17 (acme)", location: "global", resource_type: "GitHubRunnerMinutes", resource_family: "standard-2", description: null, amount: 2816, duration: 1440, cost: 3.52 },
    { resource_id: "a", resource_name: "Daily Usage 2026-11-17 (acme)", location: "global", resource_type: "GitHubRunnerMinutes", resource_family: "standard-4", description: null, amount: 600, duration: 1440, cost: 1.5 },
    { resource_id: "b", resource_name: "cache", location: "global", resource_type: "GitHubCacheStorage", resource_family: null, description: null, amount: 30, duration: 1440, cost: 0 },
  ],
};

describe("Ubicloud minutes with the runner's teardown (#2191)", () => {
  it("adds the teardown seconds before rounding, only for Ubicloud", () => {
    const job = makeJob({ seconds: 100, labels: UBICLOUD, runnerGroupName: "Default" });
    expect(getJobMinutes(job)).toBe(2);
    expect(getJobMinutes(job, 30)).toBe(3);
    const usage = summarizeUsage("acme/app", [job, makeJob({ seconds: 100 })], { prices: DEFAULT_PRICES, ubicloudPremium: false });
    expect(usage.byProvider.ubicloud).toEqual({ minutes: 3, usd: 0.0038, unpricedMinutes: 0 });
    expect(usage.byProvider["github-hosted"].minutes).toBe(2);
  });

  it("turns the teardown off with 0 seconds", () => {
    const job = makeJob({ seconds: 100, labels: UBICLOUD, runnerGroupName: "Default" });
    expect(summarizeUsage("acme/app", [job], { prices: DEFAULT_PRICES, ubicloudPremium: false, ubicloudOverheadSeconds: 0 }).minutes).toBe(2);
  });
});

describe("getUbicloudInvoice", () => {
  it("reads the current invoice and sums its runner minutes of every size", async () => {
    const fake = createFakeGithub([{ match: (url) => url.pathname === `/project/${PROJECT}/billing/invoice/current`, body: INVOICE }]);
    const result = await getUbicloudInvoice({ token: "secret-token", projectId: PROJECT, fetch: fake.fetch });
    expect(result).toEqual({
      ok: true,
      invoice: { from: "2026-11-01T00:00:00Z", to: "2026-11-18T06:00:00Z", runnerMinutes: 3416, runnerUsd: 5.02, subtotal: 5.02, discount: 0, credit: 2.5, total: 2.52, projectedTotal: 7.1 },
    });
    expect(fake.requests[0]?.url.origin).toBe("https://api.ubicloud.com");
  });

  it("returns a refusal as a value that names the path, never the token", async () => {
    const fake = createFakeGithub([{ match: () => true, status: 401, body: { error: { message: "invalid token" } } }]);
    const result = await getUbicloudInvoice({ token: "secret-token", projectId: PROJECT, fetch: fake.fetch });
    expect(result).toEqual({ ok: false, error: `Ubicloud GET /project/${PROJECT}/billing/invoice/current answered 401` });
  });

  it("refuses an answer of another shape", async () => {
    const fake = createFakeGithub([{ match: () => true, body: { items: [] } }]);
    expect(await getUbicloudInvoice({ token: "t", projectId: PROJECT, fetch: fake.fetch })).toMatchObject({ ok: false, error: expect.stringContaining("unexpected shape") as unknown });
  });
});

describe("buildUbicloudMonth", () => {
  it("sets the month against the credit: left while it covers, over once it does not", () => {
    const base = { source: "estimate" as const, from: "2026-11-01T00:00:00.000Z", to: "2026-11-18T06:30:00.000Z", minutes: 1000, credit: 2.5 };
    expect(buildUbicloudMonth({ ...base, usd: 1.25 })).toMatchObject({ usd: 1.25, creditLeft: 1.25, overCredit: 0, partial: false, invoice: null });
    expect(buildUbicloudMonth({ ...base, usd: 5.02 })).toMatchObject({ creditLeft: 0, overCredit: 2.52 });
    expect(buildUbicloudMonth({ ...base, usd: 2.5 })).toMatchObject({ creditLeft: 0, overCredit: 0 });
  });

  it("takes the month of a time, in UTC", () => {
    expect(getMonthStart(new Date("2027-01-02T07:40:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("the report's Ubicloud month", () => {
  const FROM = new Date("2026-11-16T06:30:00Z");
  const TO = new Date("2026-11-18T06:30:00Z");
  const collected = { repository: "acme/app", jobs: [makeJob({ seconds: 100, labels: UBICLOUD, runnerGroupName: "Default" })], partial: [], runs: { counted: 1, fromCache: 0, running: 0, skipped: 0 }, cache: { version: 2 as const, runs: {} }, error: null };

  it("says an estimated Ubicloud cost is a lower bound and shows the month against the credit", () => {
    const month = buildUbicloudMonth({ source: "estimate", from: "2026-11-01T00:00:00.000Z", to: TO.toISOString(), minutes: 3400, usd: 4.25, credit: 2.5 });
    const report = buildReport({ collected: [collected], from: FROM, to: TO, generatedAt: TO, priceOptions: { prices: DEFAULT_PRICES, ubicloudPremium: false }, ubicloudMonth: month });
    expect(report.partial).toBe(false);
    expect(report.prices.ubicloudOverheadSeconds).toBe(30);
    expect(report.notes).toEqual([expect.stringContaining("plus 30 s of runner teardown") as unknown]);
    const markdown = renderMarkdown(report);
    expect(markdown).toContain("## Ubicloud this month");
    expect(markdown).toContain("Estimated from the jobs from 2026-11-01 00:00 to 2026-11-18 06:30 UTC (a lower bound): 3400 runner minutes, 4.25 USD, against the monthly credit of 2.50 USD.");
    expect(markdown).toContain("Over the credit by 1.75 USD.");
  });

  it("drops the estimate note when the month comes from the invoice", () => {
    const month = buildUbicloudMonth({ source: "invoice", from: INVOICE.begin_time, to: TO.toISOString(), minutes: 3416, usd: 5.02, credit: 2.5, invoice: { subtotal: 5.02, discount: 0, credit: 2.5, total: 2.52, projectedTotal: null } });
    const report = buildReport({ collected: [collected], from: FROM, to: TO, generatedAt: TO, priceOptions: { prices: DEFAULT_PRICES, ubicloudPremium: false }, ubicloudMonth: month });
    expect(report.notes).toEqual([]);
    const markdown = renderMarkdown(report);
    expect(markdown).toContain("Billed by Ubicloud from 2026-11-01 00:00 to 2026-11-18 06:30 UTC: 3416 runner minutes, 5.02 USD, against the monthly credit of 2.50 USD.");
    expect(markdown).toContain("Invoice so far: 2.52 USD after 2.50 USD of credit; Ubicloud projects unknown USD for the month.");
  });
});

describe("report on Ubicloud runners", () => {
  const NOW = new Date("2026-11-18T06:30:00Z");
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ci-usage-ubicloud-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const ubicloudJob = { labels: UBICLOUD, runner_group_name: "Default", runner_name: "ubicloud-vm-1" };
  const ROUTES: FakeRoute[] = [
    { match: (url) => url.pathname === "/repos/acme/app/actions/runs" && (url.searchParams.get("created") ?? "").startsWith("2026-11-17T00:00:00Z"), body: { total_count: 1, workflow_runs: [makeRun(1)] } },
    { match: (url) => url.pathname === "/repos/acme/app/actions/runs" && (url.searchParams.get("created") ?? "").startsWith("2026-11-05T00:00:00Z"), body: { total_count: 1, workflow_runs: [makeRun(2, { updated_at: "2026-11-05T10:10:00Z" })] } },
    { match: (url) => url.pathname === "/repos/acme/app/actions/runs", body: { total_count: 0, workflow_runs: [] } },
    // 150 s of job: 3 minutes with 30 s of teardown.
    { match: (url) => url.pathname === "/repos/acme/app/actions/runs/1/jobs", body: { total_count: 1, jobs: [makeApiJob(11, 1, ubicloudJob)] } },
    { match: (url) => url.pathname === "/repos/acme/app/actions/runs/2/jobs", body: { total_count: 1, jobs: [makeApiJob(21, 2, { ...ubicloudJob, started_at: "2026-11-05T10:00:00Z", completed_at: "2026-11-05T10:09:10Z" })] } },
    { match: (url) => url.pathname === `/project/${PROJECT}/billing/invoice/current`, body: INVOICE },
  ];

  function makeContext(env: NodeJS.ProcessEnv = { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "acme/app" }): CommandContext & { out: string[]; err: string[]; fake: ReturnType<typeof createFakeGithub> } {
    const out: string[] = [];
    const err: string[] = [];
    const fake = createFakeGithub(ROUTES);
    return { cwd: dir, env, write: (text) => out.push(text), writeError: (text) => err.push(text), fetch: fake.fetch, now: () => NOW, out, err, fake };
  }

  function readReport(): CiUsageReport {
    return JSON.parse(readFileSync(join(dir, "ci-usage.json"), "utf8")) as CiUsageReport;
  }

  it("estimates the month from the jobs read back to its first day, and caches those runs too", async () => {
    const context = makeContext();
    expect(await runCommand(["report", "--days", "2", "--cache", "runs.json"], context)).toBe(0);
    const report = readReport();
    expect(report.totals.byProvider.ubicloud.minutes).toBe(3);
    expect(report.ubicloudMonth).toMatchObject({ source: "estimate", from: "2026-11-01T00:00:00.000Z", minutes: 3 + 10, usd: 0.0163, credit: 2.5, creditLeft: 2.4837, overCredit: 0, partial: false });
    expect(Object.keys((JSON.parse(readFileSync(join(dir, "runs.json"), "utf8")) as { runs: object }).runs).sort()).toEqual(["1:1", "2:1"]);
    expect(context.out).toContain("Ubicloud this month (estimate): 0.02 USD of 2.50 USD credit, 2.48 USD left\n");
  });

  it("reads the month from the Ubicloud invoice with a project and a token", async () => {
    const context = makeContext({ GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "acme/app", UBICLOUD_TOKEN: "secret-token" });
    expect(await runCommand(["report", "--days", "2", "--ubicloud-project", PROJECT, "--ubicloud-credit", "2.5"], context)).toBe(0);
    expect(readReport().ubicloudMonth).toMatchObject({ source: "invoice", minutes: 3416, usd: 5.02, overCredit: 2.52 });
    expect(context.fake.requests.some((request) => request.url.pathname === "/repos/acme/app/actions/runs/2/jobs")).toBe(false);
    const call = context.fake.requests.find((request) => request.url.pathname.startsWith("/project/"));
    expect(call?.url.origin).toBe("https://api.ubicloud.com");
  });

  it("refuses a project without a token, a bad project id, credit or teardown", async () => {
    const context = makeContext();
    expect(await runCommand(["report", "--ubicloud-project", "nope", "--ubicloud-credit=-1", "--ubicloud-overhead-seconds", "2.5"], context)).toBe(1);
    const error = context.err.join("");
    expect(error).toContain('--ubicloud-project must be a Ubicloud project id (26 lowercase letters and digits), not "nope"');
    expect(error).toContain("--ubicloud-project needs UBICLOUD_TOKEN");
    expect(error).toContain('--ubicloud-credit must be USD, 0 or more, not "-1"');
    expect(error).toContain('--ubicloud-overhead-seconds must be a whole number of seconds from 0 to 600, not "2.5"');
  });
});
