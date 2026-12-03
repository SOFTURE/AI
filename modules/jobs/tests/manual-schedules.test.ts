// On-demand schedules (`{ manual: true }`): never enqueued by the worker, the tick or runDueJobs, run only by
// runScheduleNow with the same join and follow-up rules, never late, and their successes and failures still recorded.
import { ok, systemClock, type ErrorCode } from "@softure-ai/core";
import { defineJobHandler, failJob, jobs, jobsMessages, type JobHandlers, type JobSchedulesInput, type JobsOptionsInput } from "@softure-ai/jobs";
import { toJobsPanelData } from "@softure-ai/jobs/next";
import {
  checkScheduleStates,
  claimJobs,
  enqueueDueSchedules,
  getQueueStats,
  getScheduleSlot,
  runJobsTick,
  runScheduleNow,
  SCHEDULE_DEDUP_KEY,
  SCHEDULE_FOLLOW_UP_DEDUP_KEY,
  type JobsLogger,
} from "@softure-ai/jobs/server";
import { listJobs, recordJobHooks, runDueJobs } from "@softure-ai/jobs/testing";
import { runJobWorker } from "@softure-ai/jobs/worker";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestJobs, NOW, type TestJobs } from "./support.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const SCHEDULES = {
  "app.scan": { manual: true, payload: { scope: "all" } },
  "app.prune": { every: "1h" },
} satisfies JobsOptionsInput["schedules"];

const silentLogger: JobsLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

function countingHandler(): { runs: unknown[]; handler: JobHandlers[string] } {
  const runs: unknown[] = [];
  const handler = defineJobHandler({
    payload: z.record(z.string(), z.unknown()),
    run: (payload) => {
      runs.push(payload);
      return Promise.resolve(ok());
    },
  });
  return { runs, handler };
}

function switchableHandler(): { setFailing: (code: ErrorCode | null) => void; handler: JobHandlers[string] } {
  let failing: ErrorCode | null = null;
  const handler = defineJobHandler({ payload: z.record(z.string(), z.unknown()), run: () => Promise.resolve(failing === null ? ok() : failJob(failing)) });
  return { setFailing: (code) => (failing = code), handler };
}

describe("the manual schedule option", () => {
  it("accepts manual: true, with or without a payload", () => {
    expect(() => jobs({ schedules: { "app.scan": { manual: true } } })).not.toThrow();
    expect(() => jobs({ schedules: { "app.scan": { manual: true, payload: { scope: "all" } } } })).not.toThrow();
  });

  it.each([
    [{ manual: true, every: "1h" }, "- options.schedules.app.scan.every: set exactly one of every, at or manual"],
    [{ manual: true, at: ["09:00"], timeZone: "UTC" }, "- options.schedules.app.scan.every: set exactly one of every, at or manual"],
    [{ manual: true, timeZone: "UTC" }, "- options.schedules.app.scan.timeZone: applies to at only"],
    [{ manual: true, daysOfWeek: [1] }, "- options.schedules.app.scan.daysOfWeek: applies to at only"],
    [{ manual: true, daysOfMonth: [1] }, "- options.schedules.app.scan.daysOfMonth: applies to at only"],
    [{ manual: false }, "- options.schedules.app.scan.manual"],
  ])("refuses %j", (schedule, message) => {
    expect(() => jobs({ schedules: { "app.scan": schedule as JobSchedulesInput[string] } })).toThrow(message);
  });
});

describe("getScheduleSlot of an on-demand schedule", () => {
  it("has no slot", () => {
    expect(getScheduleSlot({ manual: true, payload: {} }, NOW)).toBeNull();
  });
});

describe("enqueueing on-demand schedules", () => {
  let test: TestJobs;

  afterEach(async () => {
    await test.database.close();
  });

  it("is never enqueued by enqueueDueSchedules, while a periodic schedule beside it is", async () => {
    test = await createTestJobs({ schedules: SCHEDULES });
    expect(await enqueueDueSchedules(test.ctx)).toEqual(["app.prune"]);
    test.clock.advance(7 * DAY_MS);
    // The new period joins the pending prune run; the scan is still never enqueued.
    expect(await enqueueDueSchedules(test.ctx)).toEqual(["app.prune"]);
    expect((await listJobs(test.database.db)).map((job) => job.queue)).toEqual(["app.prune"]);
  });

  it("is never enqueued by runDueJobs or a Workers tick", async () => {
    test = await createTestJobs({ schedules: SCHEDULES });
    const scan = countingHandler();
    const handlers = { "app.scan": scan.handler, "app.prune": countingHandler().handler };
    await runDueJobs(test.ctx, { handlers, logger: silentLogger });
    await runJobsTick({ config: test.ctx.config, db: test.ctx.db, clock: test.clock, handlers, logger: silentLogger, runId: "tick:test" });
    expect(scan.runs).toEqual([]);
    expect((await listJobs(test.database.db)).map((job) => job.queue)).toEqual(["app.prune"]);
  });

  it("is never enqueued by the worker when it starts", async () => {
    test = await createTestJobs({ schedules: SCHEDULES, pollIntervalMs: 50 });
    const scan = countingHandler();
    const prune = countingHandler();
    const controller = new AbortController();
    const worker = runJobWorker({
      db: test.database.db,
      config: test.ctx.config,
      handlers: { "app.scan": scan.handler, "app.prune": prune.handler },
      signal: controller.signal,
      logger: silentLogger,
      clock: systemClock,
    });

    const deadline = Date.now() + 5000;
    while (prune.runs.length === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    await new Promise((resolve) => setTimeout(resolve, 200));
    controller.abort();
    await worker;

    expect(prune.runs).toEqual([{}]);
    expect(scan.runs).toEqual([]);
  });
});

describe("runScheduleNow of an on-demand schedule", () => {
  let test: TestJobs;

  afterEach(async () => {
    await test.database.close();
  });

  it("enqueues a run with the schedule's payload, joins a pending one and queues one follow-up behind a running one", async () => {
    test = await createTestJobs({ schedules: SCHEDULES });
    const first = await runScheduleNow(test.ctx, "app.scan");
    expect(first).toEqual(ok({ id: expect.any(String) as string, isDuplicate: false }));
    expect(await runScheduleNow(test.ctx, "app.scan")).toEqual(ok({ id: first.ok ? first.value.id : "", isDuplicate: true }));

    await claimJobs(test.ctx, { queue: "app.scan", limit: 1, workerId: "worker-1" });
    expect(await runScheduleNow(test.ctx, "app.scan")).toMatchObject({ ok: true, value: { isDuplicate: false } });
    expect(await runScheduleNow(test.ctx, "app.scan")).toMatchObject({ ok: true, value: { isDuplicate: true } });

    expect((await listJobs(test.database.db)).map((job) => [job.status, job.dedupKey, job.payload, job.origin])).toEqual([
      ["running", SCHEDULE_DEDUP_KEY, { scope: "all" }, "manual"],
      ["pending", SCHEDULE_FOLLOW_UP_DEDUP_KEY, { scope: "all" }, "manual"],
    ]);
  });

  it("runs once a worker drains the queue", async () => {
    test = await createTestJobs({ schedules: SCHEDULES });
    const scan = countingHandler();
    await runScheduleNow(test.ctx, "app.scan", { origin: "e2e" });
    await runDueJobs(test.ctx, { handlers: { "app.scan": scan.handler }, logger: silentLogger });
    expect(scan.runs).toEqual([{ scope: "all" }]);
  });
});

describe("the state of an on-demand schedule", () => {
  let test: TestJobs;

  afterEach(async () => {
    await test.database.close();
  });

  async function getSchedule(queue: string) {
    return (await getQueueStats(test.ctx)).find((stats) => stats.queue === queue)?.schedule;
  }

  it("reports no period and is never late, before and long after any run", async () => {
    test = await createTestJobs({ schedules: SCHEDULES });
    const idle = { everySeconds: null, lastEnqueuedAt: null, lastSucceededAt: null, lastFailedAt: null, lastFailureCode: null, isLate: false, isFailing: false };
    expect(await getSchedule("app.scan")).toEqual(idle);
    test.clock.advance(30 * DAY_MS);
    expect(await getSchedule("app.scan")).toEqual(idle);
  });

  it("records when a run was last enqueued, its success and its failure", async () => {
    test = await createTestJobs({ schedules: SCHEDULES, queues: { "app.scan": { maxAttempts: 1 } } });
    const { setFailing, handler } = switchableHandler();
    await runScheduleNow(test.ctx, "app.scan");
    await runDueJobs(test.ctx, { handlers: { "app.scan": handler }, logger: silentLogger });
    expect(await getSchedule("app.scan")).toMatchObject({ everySeconds: null, lastEnqueuedAt: NOW, lastSucceededAt: NOW, isLate: false, isFailing: false });

    test.clock.advance(DAY_MS);
    setFailing("app.source_down");
    await runScheduleNow(test.ctx, "app.scan");
    await runDueJobs(test.ctx, { handlers: { "app.scan": handler }, logger: silentLogger });
    expect(await getSchedule("app.scan")).toMatchObject({
      lastEnqueuedAt: test.clock.now(),
      lastSucceededAt: NOW,
      lastFailedAt: test.clock.now(),
      lastFailureCode: "app.source_down",
      isLate: false,
      isFailing: true,
    });
  });

  it("reports failing and the recovery to onScheduleStateChanged, and never late", async () => {
    const recorder = recordJobHooks();
    test = await createTestJobs({ schedules: SCHEDULES, queues: { "app.scan": { maxAttempts: 1 } }, ...recorder.options });
    const { setFailing, handler } = switchableHandler();
    const handlers = { "app.scan": handler };

    setFailing("app.source_down");
    await runScheduleNow(test.ctx, "app.scan");
    await runDueJobs(test.ctx, { handlers, logger: silentLogger });
    test.clock.advance(30 * DAY_MS);
    await checkScheduleStates(test.ctx);
    setFailing(null);
    await runScheduleNow(test.ctx, "app.scan");
    await runDueJobs(test.ctx, { handlers, logger: silentLogger });

    expect(recorder.scheduleStateChanges).toEqual([
      { queue: "app.scan", state: "failing", lastFailureCode: "app.source_down", at: NOW },
      { queue: "app.scan", state: "healthy", lastFailureCode: "app.source_down", at: test.clock.now() },
    ]);
  });

  it("shows on the panel as run only on demand, with Run now", async () => {
    test = await createTestJobs({ schedules: SCHEDULES });
    const stats = await getQueueStats(test.ctx);
    const { queues } = toJobsPanelData({ stats, jobs: [], syncItems: [] }, jobsMessages.en, test.ctx.config);
    expect(queues.find((queue) => queue.queue === "app.scan")).toEqual({
      queue: "app.scan",
      details: ["Pending 0 · running 0 · succeeded 0 · failed 0 · cancelled 0", "Nothing due", "Runs only on demand", "No run has succeeded yet"],
      health: "healthy",
      healthLabel: "Healthy",
      isScheduled: true,
      isPaused: false,
    });
  });
});
