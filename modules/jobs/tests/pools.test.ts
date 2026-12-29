// Shared pools: queues that name a pool run at most its concurrency jobs together in one worker (or tick), the oldest
// due job of the pool first, while queues outside the pool run beside them.
import type { Queryable } from "@softure-ai/db";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { ok, systemClock, type SoftureConfig } from "@softure-ai/core";
import { defineJobHandler, jobs, jobsOptionsSchema, type JobHandlers, type JobsOptions, type JobsOptionsInput } from "@softure-ai/jobs";
import { enqueueJob, getJob, runJobsTick, type JobsContext, type JobsLogFields, type JobsLogger } from "@softure-ai/jobs/server";
import { runJobWorker } from "@softure-ai/jobs/worker";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { claimJobs } from "@softure-ai/jobs/server";
import { countFreeClaims, listClaimableQueues } from "../src/server/pools.js";
import { createConfig, createTestJobs, NOW, type TestJobs } from "./support.js";

const silentLogger: JobsLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

/** render and draft share the pool `heavy` (one at a time); mail stays outside it. */
const POOLED = {
  pollIntervalMs: 50,
  pools: { heavy: { concurrency: 1 } },
  queues: {
    "reel.draft": { pool: "heavy", concurrency: 2 },
    "reel.render": { pool: "heavy" },
    "mail.send": { maxAttempts: 1 },
  },
} satisfies Partial<JobsOptionsInput>;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check: () => Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("waitFor: timed out");
    await delay(20);
  }
}

/** Handlers that record the order jobs started in and the peak of pooled jobs running at once. */
function createRecordingHandlers(): { handlers: JobHandlers; started: string[]; peak: () => number; mailOverlapped: () => boolean } {
  const started: string[] = [];
  let pooled = 0;
  let peak = 0;
  let isMailOverlapped = false;
  const pooledHandler = (queue: string) =>
    defineJobHandler({
      payload: z.object({ name: z.string() }),
      run: async ({ name }) => {
        started.push(`${queue}:${name}`);
        pooled += 1;
        peak = Math.max(peak, pooled);
        await delay(60);
        pooled -= 1;
        return ok();
      },
    });
  return {
    started,
    peak: () => peak,
    mailOverlapped: () => isMailOverlapped,
    handlers: {
      "reel.draft": pooledHandler("reel.draft"),
      "reel.render": pooledHandler("reel.render"),
      "mail.send": defineJobHandler({
        payload: z.object({ name: z.string() }),
        run: () => {
          isMailOverlapped ||= pooled > 0;
          return Promise.resolve(ok());
        },
      }),
    },
  };
}

function parseOptions(input: Partial<JobsOptionsInput>): JobsOptions {
  return jobsOptionsSchema.parse(input);
}

describe("jobs pool options", () => {
  it("default a pool's concurrency to 1", () => {
    expect(parseOptions({ pools: { heavy: {} }, queues: { render: { pool: "heavy" } } }).pools).toEqual({ heavy: { concurrency: 1 } });
  });

  it("refuse a queue that names a pool pools does not define", () => {
    expect(() => parseOptions({ queues: { render: { pool: "heavy" } } })).toThrow("names a pool that pools does not define: heavy");
  });

  it("refuse a pool name that is not lowercase", () => {
    expect(() => parseOptions({ pools: { Heavy: {} }, queues: { render: {} } })).toThrow("is not a pool name");
  });

  it("refuse a pool concurrency below 1", () => {
    expect(() => parseOptions({ pools: { heavy: { concurrency: 0 } }, queues: { render: { pool: "heavy" } } })).toThrow();
  });

  it("are accepted by the module factory", () => {
    expect(() => jobs({ pools: { heavy: { concurrency: 2 } }, queues: { render: { pool: "heavy" } } })).not.toThrow();
  });
});

describe("countFreeClaims", () => {
  const options = parseOptions(POOLED);

  it("caps a pooled queue's own room by its pool's room", () => {
    expect(countFreeClaims(options, "reel.draft", new Map())).toBe(1);
    expect(countFreeClaims(options, "reel.draft", new Map([["reel.render", { size: 1 }]]))).toBe(0);
    expect(countFreeClaims(options, "reel.render", new Map([["reel.render", { size: 1 }]]))).toBe(0);
  });

  it("leaves a queue outside every pool its own room", () => {
    expect(countFreeClaims(options, "mail.send", new Map([["reel.render", { size: 1 }]]))).toBe(1);
  });

  it("throws on a pool the options do not define, a bug in hand-made options", () => {
    const broken = { ...options, pools: {} };
    expect(() => countFreeClaims(broken, "reel.render", new Map())).toThrow('@softure-ai/jobs: unknown pool "heavy"');
  });
});

describe("listClaimableQueues", () => {
  let test: TestJobs;

  afterEach(async () => {
    await test.database.close();
  });

  const ALL = ["mail.send", "reel.draft", "reel.render"];

  it("names only the queues with a due job: a pool's queues first, oldest due pending job first", async () => {
    test = await createTestJobs(POOLED);
    expect(await listClaimableQueues(test.ctx, ALL, new Map())).toEqual([]);

    await enqueueJob(test.ctx, { queue: "reel.draft", payload: { name: "newer" } });
    expect(await listClaimableQueues(test.ctx, ALL, new Map())).toEqual(["reel.draft"]);

    await enqueueJob(test.ctx, { queue: "reel.render", payload: { name: "older" }, runAt: new Date(NOW.getTime() - 60_000) });
    await enqueueJob(test.ctx, { queue: "mail.send", payload: { name: "mail" }, runAt: new Date(NOW.getTime() - 120_000) });
    expect(await listClaimableQueues(test.ctx, ALL, new Map())).toEqual(["reel.render", "reel.draft", "mail.send"]);
  });

  it("leaves out a job that is not due yet and a job that runs within its lease", async () => {
    test = await createTestJobs(POOLED);
    await enqueueJob(test.ctx, { queue: "mail.send", payload: { name: "later" }, runAt: new Date(NOW.getTime() + 1000) });
    await enqueueJob(test.ctx, { queue: "reel.render", payload: { name: "running" } });
    await claimJobs(test.ctx, { queue: "reel.render", limit: 1, workerId: "other" });

    expect(await listClaimableQueues(test.ctx, ALL, new Map())).toEqual([]);
    test.clock.advance(1000);
    expect(await listClaimableQueues(test.ctx, ALL, new Map())).toEqual(["mail.send"]);
  });

  it("names a queue whose only work is a running job with an ended lease, after its pool's queues with a due job", async () => {
    test = await createTestJobs(POOLED);
    await enqueueJob(test.ctx, { queue: "reel.render", payload: { name: "lost" } });
    await claimJobs(test.ctx, { queue: "reel.render", limit: 1, workerId: "dead" });
    // The default lease is five minutes.
    test.clock.advance(301_000);
    await enqueueJob(test.ctx, { queue: "reel.draft", payload: { name: "due" } });

    expect(await listClaimableQueues(test.ctx, ALL, new Map())).toEqual(["reel.draft", "reel.render"]);
  });

  it("names a queue whose ended lease has no attempts left or a cancel asked, so the claim settles it", async () => {
    test = await createTestJobs(POOLED);
    const exhausted = await enqueueJob(test.ctx, { queue: "mail.send", payload: { name: "exhausted" } });
    await claimJobs(test.ctx, { queue: "mail.send", limit: 1, workerId: "dead" });
    test.clock.advance(301_000);

    expect(await listClaimableQueues(test.ctx, ALL, new Map())).toEqual(["mail.send"]);
    expect(await claimJobs(test.ctx, { queue: "mail.send", limit: 1, workerId: "next", logger: silentLogger })).toEqual([]);
    expect(await getJob(test.ctx, exhausted.id)).toMatchObject({ status: "failed", lastError: "jobs.lease_expired" });
    expect(await listClaimableQueues(test.ctx, ALL, new Map())).toEqual([]);
  });

  it("leaves out a queue without a free slot and reads nothing when none has one", async () => {
    test = await createTestJobs(POOLED);
    await enqueueJob(test.ctx, { queue: "mail.send", payload: { name: "mail" } });
    await enqueueJob(test.ctx, { queue: "reel.draft", payload: { name: "draft" } });
    const failing = { ...test.ctx, db: new Proxy(test.ctx.db, { get: () => () => { throw new Error("read"); } }) };

    // The pool is full (a render runs), so only the mail queue has a slot.
    expect(await listClaimableQueues(test.ctx, ALL, new Map([["reel.render", { size: 1 }]]))).toEqual(["mail.send"]);
    expect(await listClaimableQueues(failing, ALL, new Map([["reel.render", { size: 1 }], ["mail.send", { size: 1 }]]))).toEqual([]);
  });

  it("sends one statement whatever the number of queues", async () => {
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`app.queue-${String(index)}`, {}]));
    test = await createTestJobs({ ...POOLED, queues: { ...POOLED.queues, ...many } });
    const counted = countStatements(test.ctx.db);
    await listClaimableQueues({ ...test.ctx, db: counted.db }, ALL, new Map());
    expect(counted.count()).toBe(1);
    await listClaimableQueues({ ...test.ctx, db: counted.db }, [...ALL, ...Object.keys(many)], new Map());
    expect(counted.count()).toBe(2);
  });
});

describe("runJobWorker with a pool", () => {
  let database: TestDatabase;
  let config: SoftureConfig;
  let ctx: JobsContext;

  async function setUp(): Promise<void> {
    config = createConfig(POOLED);
    database = await createTestDatabase(config.modules);
    ctx = { db: database.db, clock: systemClock, config };
  }

  afterEach(async () => {
    await database.close();
  });

  it("runs a pool's jobs one after the other, the oldest due first, while a queue outside the pool runs beside them", async () => {
    await setUp();
    const recording = createRecordingHandlers();
    const past = (seconds: number) => new Date(Date.now() - seconds * 1000);
    const ids = [
      (await enqueueJob(ctx, { queue: "reel.draft", payload: { name: "2" }, runAt: past(20) })).id,
      (await enqueueJob(ctx, { queue: "reel.render", payload: { name: "1" }, runAt: past(30) })).id,
      (await enqueueJob(ctx, { queue: "reel.draft", payload: { name: "3" }, runAt: past(10) })).id,
      (await enqueueJob(ctx, { queue: "reel.render", payload: { name: "4" }, runAt: past(5) })).id,
    ];
    const controller = new AbortController();
    const worker = runJobWorker({ db: database.db, config, handlers: recording.handlers, signal: controller.signal, logger: silentLogger, workerId: "test" });
    await waitFor(() => Promise.resolve(recording.started.length === 1));
    const mailId = (await enqueueJob(ctx, { queue: "mail.send", payload: { name: "beside" } })).id;

    await waitFor(async () => (await Promise.all([...ids, mailId].map((id) => getJob(ctx, id)))).every((job) => job?.status === "succeeded"));
    controller.abort();
    await worker;

    expect(recording.peak()).toBe(1);
    expect(recording.started).toEqual(["reel.render:1", "reel.draft:2", "reel.draft:3", "reel.render:4"]);
    expect(recording.mailOverlapped()).toBe(true);
  });

  it("claims nothing in a round whose queues could not be read, and logs it once per round", async () => {
    await setUp();
    const recording = createRecordingHandlers();
    const id = (await enqueueJob(ctx, { queue: "reel.render", payload: { name: "1" } })).id;
    const switchable = createSwitchableDatabase(database.db);
    const lines: { level: string; message: string; fields: JobsLogFields | undefined }[] = [];
    const write = (level: string) => (message: string, fields?: JobsLogFields) => lines.push({ level, message, fields });
    const logger: JobsLogger = { info: write("info"), warn: write("warn"), error: write("error") };
    switchable.fail(Object.assign(new Error("relation missing"), { code: "42P01" }));
    const controller = new AbortController();
    const worker = runJobWorker({ db: switchable.db, config, handlers: recording.handlers, signal: controller.signal, logger, workerId: "test" });
    await delay(200);

    const failures = lines.filter((line) => line.message === "could not claim jobs");
    expect(failures.length).toBeGreaterThanOrEqual(2);
    expect(failures.every((line) => line.fields?.queue === undefined)).toBe(true);
    expect(recording.started).toEqual([]);

    switchable.fail(undefined);
    await waitFor(async () => (await getJob(ctx, id))?.status === "succeeded");
    controller.abort();
    await worker;
  });
});

describe("runJobsTick with a pool", () => {
  let test: TestJobs;

  afterEach(async () => {
    await test.database.close();
  });

  it("runs a pool's due jobs one at a time, the oldest due first", async () => {
    test = await createTestJobs(POOLED);
    const recording = createRecordingHandlers();
    await enqueueJob(test.ctx, { queue: "reel.draft", payload: { name: "2" } });
    await enqueueJob(test.ctx, { queue: "reel.render", payload: { name: "1" }, runAt: new Date(NOW.getTime() - 60_000) });

    const report = await runJobsTick({ config: test.ctx.config, db: test.ctx.db, clock: test.clock, handlers: recording.handlers, logger: silentLogger, runId: "tick:test" });

    expect(report.claimed).toBe(2);
    expect(recording.peak()).toBe(1);
    expect(recording.started).toEqual(["reel.render:1", "reel.draft:2"]);
  });

  it("ends a tick whose queues could not be read without claiming", async () => {
    test = await createTestJobs(POOLED);
    const recording = createRecordingHandlers();
    await enqueueJob(test.ctx, { queue: "reel.render", payload: { name: "1" } });
    await enqueueJob(test.ctx, { queue: "reel.draft", payload: { name: "2" } });
    const switchable = createSwitchableDatabase(test.ctx.db);
    const lines: string[] = [];
    const write = (level: string) => (message: string) => lines.push(`${level}: ${message}`);
    switchable.fail(Object.assign(new Error("relation missing"), { code: "42P01" }));

    const report = await runJobsTick({
      config: test.ctx.config,
      db: switchable.db,
      clock: test.clock,
      handlers: recording.handlers,
      logger: { info: write("info"), warn: write("warn"), error: write("error") },
      runId: "tick:test",
    });

    expect(report).toMatchObject({ claimed: 0, isHealthy: false });
    expect(lines).toContain("error: could not claim jobs; the next tick tries again");
    expect(recording.started).toEqual([]);
  });
});

/** The database handle with a switch: while `failure` is set, every call on it throws that error. */
function createSwitchableDatabase(db: Queryable): { db: Queryable; fail: (error: Error | undefined) => void } {
  let failure: Error | undefined;
  const proxy = new Proxy(db, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => {
        if (failure !== undefined) throw failure;
        return Reflect.apply(value, target, args);
      };
    },
  });
  return { db: proxy, fail: (error) => (failure = error) };
}

/** The database handle counting the statements started on it (`select`, `insert`, `update`, `delete`, `execute`, `transaction`). */
function countStatements(db: Queryable): { db: Queryable; count: () => number } {
  let count = 0;
  const counted = new Set(["select", "insert", "update", "delete", "execute", "transaction"]);
  const proxy = new Proxy(db, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => {
        if (typeof property === "string" && counted.has(property)) count += 1;
        return (value as (...inner: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  return { db: proxy, count: () => count };
}
