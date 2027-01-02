import { describe, expect, it } from "vitest";
import { DEFAULT_PRICES } from "../src/prices.js";
import { summarizeUsage } from "../src/usage.js";
import { makeJob } from "./fixtures.js";

const OPTIONS = { prices: DEFAULT_PRICES, ubicloudPremium: false };

describe("a rerun of failed jobs (#2191)", () => {
  // GitHub lists every job of attempt 1 again under attempt 2, with a new id but the first attempt's runner and times.
  const passed = makeJob({ id: 11, runId: 500, runAttempt: 1, name: "lint", seconds: 172, runnerName: "GitHub Actions 1000059452" });
  const failed = makeJob({ id: 12, runId: 500, runAttempt: 1, name: "test", seconds: 600, runnerName: "GitHub Actions 1000059460" });
  const copy = { ...passed, id: 21, runAttempt: 2, htmlUrl: "https://github.com/acme/app/actions/runs/500/job/21" };
  const rerun = makeJob({ id: 22, runId: 500, runAttempt: 2, name: "test", seconds: 412, runnerName: "GitHub Actions 1000059475", startedAt: "2026-11-17T11:00:00Z", completedAt: "2026-11-17T11:06:52Z" });

  it("counts a job carried over to the new attempt once, and both runs of the job that ran again", () => {
    const usage = summarizeUsage("acme/app", [passed, failed, copy, rerun], OPTIONS);
    expect(usage).toMatchObject({ runs: 1, jobs: 3, minutes: 3 + 10 + 7 });
    expect(usage.byWorkflow[0]?.byJob.find((job) => job.name === "lint")).toMatchObject({ count: 1, minutes: 3 });
  });

  it("counts the same job id once, whichever list it came from", () => {
    expect(summarizeUsage("acme/app", [passed, { ...passed }], OPTIONS)).toMatchObject({ jobs: 1, minutes: 3 });
  });

  it("keeps jobs without a runner apart by their own id", () => {
    const queued = makeJob({ id: 31, runnerName: null, seconds: 300 });
    const other = { ...queued, id: 32 };
    expect(summarizeUsage("acme/app", [queued, other], OPTIONS).queuedJobs).toEqual({ count: 2, minutes: 10 });
  });
});
