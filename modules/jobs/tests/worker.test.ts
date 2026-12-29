// The worker loop on a real clock with short intervals: it runs due jobs up to each queue's concurrency, keeps
// leases alive, stops claiming on abort and releases what the grace period did not let finish.
import type { Queryable } from "@softure-ai/db";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { err, ok, systemClock, type SoftureConfig } from "@softure-ai/core";
import { defineJobHandler, isJobCancelled, type JobsOptionsInput } from "@softure-ai/jobs";
import { enqueueJob, getJob, listJobRuns, listSyncItems, requestJobCancel, type JobsContext, type JobsLogFields, type JobsLogger } from "@softure-ai/jobs/server";
import { runJobWorker, runJobWorkerProcess } from "@softure-ai/jobs/worker";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createConfig } from "./support.js";

const FAST = { pollIntervalMs: 50 } satisfies Partial<JobsOptionsInput>;

const silentLogger: JobsLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

function createRecordingLogger(): JobsLogger & { lines: string[] } {
  const lines: string[] = [];
  const write = (level: string) => (message: string) => lines.push(`${level}: ${message}`);
  return { lines, info: write("info"), warn: write("warn"), error: write("error") };
}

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

describe("runJobWorker", () => {
  let database: TestDatabase;
  let config: SoftureConfig;
  let ctx: JobsContext;

  async function setUp(options: Partial<JobsOptionsInput> = {}): Promise<void> {
    config = createConfig({ ...FAST, ...options });
    database = await createTestDatabase(config.modules);
    ctx = { db: database.db, clock: systemClock, config };
  }

  afterEach(async () => {
    await database.close();
  });

  it("runs due jobs until aborted, with at most the queue's concurrency at once", async () => {
    await setUp();
    let active = 0;
    let peak = 0;
    const handlers = {
      "ai.reply": defineJobHandler({
        payload: z.object({}),
        run: async () => {
          active += 1;
          peak = Math.max(peak, active);
          await delay(30);
          active -= 1;
          return ok();
        },
      }),
    };
    const ids = await Promise.all([1, 2, 3, 4, 5].map(async () => (await enqueueJob(ctx, { queue: "ai.reply", payload: {} })).id));
    const controller = new AbortController();
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger: silentLogger, workerId: "test" });

    await waitFor(async () => (await Promise.all(ids.map((id) => getJob(ctx, id)))).every((job) => job?.status === "succeeded"));
    controller.abort();
    await worker;
    expect(peak).toBe(2);
  });

  it("prunes sync ledger items past their retention on its first round", async () => {
    await setUp();
    const longAgo = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
    await database.client.query(
      `INSERT INTO jobs.sync_items (source, item_id, status, attempts, first_seen_at, last_seen_at, updated_at, finished_at)
       VALUES ('gmail.inbox', 'old', 'done', 1, $1, $1, $1, $1), ('gmail.inbox', 'recent', 'done', 1, now(), now(), now(), now())`,
      [longAgo],
    );
    const logger = createRecordingLogger();
    const controller = new AbortController();
    const handlers = { "ai.reply": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) }) };
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger, workerId: "test" });

    await waitFor(async () => (await listSyncItems(ctx)).length === 1);
    controller.abort();
    await worker;
    expect((await listSyncItems(ctx)).map((item) => item.itemId)).toEqual(["recent"]);
    expect(logger.lines).toContain("info: pruned sync ledger items");
  });

  it("picks up a job enqueued while it waits", async () => {
    await setUp();
    const controller = new AbortController();
    const handlers = { "ai.reply": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) }) };
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger: silentLogger });
    await delay(100);
    const { id } = await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
    await waitFor(async () => (await getJob(ctx, id))?.status === "succeeded");
    controller.abort();
    await worker;
  });

  it("keeps a long job's lease alive", async () => {
    await setUp();
    const controller = new AbortController();
    let lockedUntil: Date | null | undefined;
    const handlers = {
      "ai.reply": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { job }) => {
          await delay(200);
          lockedUntil = (await getJob(ctx, job.id))?.lockedUntil;
          return ok();
        },
      }),
    };
    const { id } = await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
    const claimedAt = Date.now();
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger: silentLogger, heartbeatMs: 40 });
    await waitFor(async () => (await getJob(ctx, id))?.status === "succeeded");
    controller.abort();
    await worker;
    // The claim set the lease to claim time + 60 s; a heartbeat moved it later.
    expect(lockedUntil?.getTime()).toBeGreaterThan(claimedAt + 60_000 + 100);
  });

  it("on abort waits for running jobs within the grace period", async () => {
    await setUp({ shutdownGraceMs: 1000 });
    const controller = new AbortController();
    let started = false;
    const handlers = {
      "ai.reply": defineJobHandler({
        payload: z.object({}),
        run: async () => {
          started = true;
          await delay(150);
          return ok();
        },
      }),
    };
    const { id } = await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger: silentLogger });
    await waitFor(() => Promise.resolve(started));
    controller.abort();
    await worker;
    expect(await getJob(ctx, id)).toMatchObject({ status: "succeeded" });
  });

  it("after the grace period aborts the handler and releases its job with the attempt given back", async () => {
    await setUp({ shutdownGraceMs: 50 });
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    const handlers = {
      "mail.send": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return err("app.aborted");
        },
      }),
    };
    const logger = createRecordingLogger();
    const { id } = await enqueueJob(ctx, { queue: "mail.send", payload: {} });
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger });
    await waitFor(() => Promise.resolve(handlerSignal !== undefined));
    controller.abort();
    await worker;
    expect(handlerSignal?.aborted).toBe(true);
    expect(await getJob(ctx, id)).toMatchObject({ status: "pending", attempts: 0, lockedBy: null, lastError: null });
    expect(logger.lines).toContain("info: job released for another worker");
  });

  it("aborts a cancelled job's handler on the next heartbeat and ends the job cancelled", async () => {
    await setUp();
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    const handlers = {
      "ai.reply": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return ok();
        },
      }),
    };
    const logger = createRecordingLogger();
    const { id } = await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger, heartbeatMs: 40 });
    await waitFor(() => Promise.resolve(handlerSignal !== undefined));

    const requested = await requestJobCancel(ctx, id);
    expect(requested).toMatchObject({ ok: true, value: { status: "running" } });
    await waitFor(async () => (await getJob(ctx, id))?.status === "cancelled");
    controller.abort();
    await worker;

    expect(handlerSignal !== undefined && isJobCancelled(handlerSignal)).toBe(true);
    expect(await getJob(ctx, id)).toMatchObject({ status: "cancelled", attempts: 1, lockedBy: null, lastError: null });
    expect(await listJobRuns(ctx)).toMatchObject([{ jobId: id, outcome: "cancelled", errorCode: "jobs.cancelled" }]);
    expect(logger.lines).toContain("info: job cancelled by an operator; its handler is aborted");
  });

  it("aborts a handler whose lease ran out while every heartbeat failed", async () => {
    await setUp();
    let offsetMs = 0;
    const clock = { now: () => new Date(Date.now() + offsetMs) };
    const switchable = createSwitchableDatabase(database.db);
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    const handlers = {
      "ai.reply": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return ok();
        },
      }),
    };
    const logger = createRecordingLogger();
    await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
    const worker = runJobWorker({ db: switchable.db, config, clock, handlers, signal: controller.signal, logger, heartbeatMs: 40, workerId: "test" });
    await waitFor(() => Promise.resolve(handlerSignal !== undefined));

    switchable.fail(sqlError("57P01"));
    await delay(150);
    const wasAbortedEarly = handlerSignal?.aborted === true;
    offsetMs = 61_000;
    await waitFor(() => Promise.resolve(handlerSignal?.aborted === true));
    switchable.fail(undefined);
    controller.abort();
    await worker;

    expect(wasAbortedEarly).toBe(false);
    expect(logger.lines).toContain("warn: job lease ran out while it could not be extended; its handler is aborted");
  });

  it("aborts a handler at its lease end while a heartbeat hangs instead of failing", async () => {
    await setUp();
    let offsetMs = 0;
    const clock = { now: () => new Date(Date.now() + offsetMs) };
    const switchable = createHangableDatabase(database.db);
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    const handlers = {
      "ai.reply": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return ok();
        },
      }),
    };
    const logger = createRecordingLogger();
    await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
    const worker = runJobWorker({ db: switchable.db, config, clock, handlers, signal: controller.signal, logger, heartbeatMs: 40, workerId: "test" });
    await waitFor(() => Promise.resolve(handlerSignal !== undefined));

    switchable.hang(true);
    await delay(150);
    const wasAbortedEarly = handlerSignal?.aborted === true;
    offsetMs = 61_000;
    await waitFor(() => Promise.resolve(handlerSignal?.aborted === true));
    switchable.hang(false);
    controller.abort();
    await worker;

    expect(wasAbortedEarly).toBe(false);
    expect(logger.lines).toContain("warn: job lease ran out while it could not be extended; its handler is aborted");
  });

  it("aborts a handler whose lease another worker took", async () => {
    await setUp();
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    const handlers = {
      "ai.reply": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return ok();
        },
      }),
    };
    const logger = createRecordingLogger();
    const { id } = await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger, heartbeatMs: 40 });
    await waitFor(() => Promise.resolve(handlerSignal !== undefined));

    await database.client.query("UPDATE jobs.jobs SET claim_token = gen_random_uuid(), locked_by = 'other' WHERE id = $1", [id]);
    await waitFor(() => Promise.resolve(handlerSignal?.aborted === true));
    controller.abort();
    await worker;

    expect(logger.lines).toContain("warn: job lease lost; its handler is aborted");
    expect(await getJob(ctx, id)).toMatchObject({ status: "running", lockedBy: "other" });
  });

  it("refuses to start without a handler for any configured queue", async () => {
    await setUp();
    await expect(runJobWorker({ db: database.db, config, handlers: {}, signal: new AbortController().signal, logger: silentLogger })).rejects.toThrow(
      "the worker has no queue to run",
    );
  });

  it("logs configured queues it has no handler for", async () => {
    await setUp();
    const logger = createRecordingLogger();
    const controller = new AbortController();
    controller.abort();
    const handlers = { "ai.reply": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) }) };
    await runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger });
    expect(logger.lines).toEqual(["warn: configured queues without a handler are not run by this worker", "info: worker started", "info: worker stopped"]);
  });
});

interface LoggedLine {
  readonly level: "info" | "warn" | "error";
  readonly message: string;
  readonly fields: JobsLogFields | undefined;
}

function createFieldLogger(): JobsLogger & { lines: LoggedLine[] } {
  const lines: LoggedLine[] = [];
  const write = (level: LoggedLine["level"]) => (message: string, fields?: JobsLogFields) => lines.push({ level, message, fields });
  return { lines, info: write("info"), warn: write("warn"), error: write("error") };
}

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

/**
 * The database handle with a switch: while `hang` is on, every top-level `update` (a heartbeat is one) waits
 * unanswered; turning it off runs the waiting ones, so nothing stays pending when the test ends. Other calls pass.
 */
function createHangableDatabase(db: Queryable): { db: Queryable; hang: (isOn: boolean) => void } {
  let isHanging = false;
  let waiting: (() => void)[] = [];
  type Step = readonly [PropertyKey, readonly unknown[]];
  const replay = (steps: readonly Step[]): unknown =>
    steps.reduce<unknown>((value, [property, args]) => Reflect.apply(Reflect.get(value as object, property) as (...a: unknown[]) => unknown, value, args), db);
  const chain = (steps: readonly Step[]): unknown =>
    new Proxy(
      {},
      {
        get: (_target, property) => {
          if (property !== "then") return (...args: unknown[]) => chain([...steps, [property, args]]);
          return (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
            const run = () => {
              Promise.resolve()
                .then(() => replay(steps))
                .then(resolve, reject);
            };
            if (isHanging) waiting.push(run);
            else run();
          };
        },
      },
    );
  const proxy = new Proxy(db, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== "function") return value;
      if (property !== "update") return (...args: unknown[]): unknown => Reflect.apply(value, target, args);
      return (...args: unknown[]): unknown => chain([[property, args]]);
    },
  });
  return {
    db: proxy,
    hang: (isOn) => {
      isHanging = isOn;
      if (isOn) return;
      const released = waiting;
      waiting = [];
      for (const run of released) run();
    },
  };
}

function sqlError(code: string): Error {
  return Object.assign(new Error("terminating connection due to administrator command"), { code });
}

describe("runJobWorker while idle", () => {
  /** The statements a worker with this many queues (two of them in a pool) sends while nothing is due, and the rounds it had time for. */
  async function countIdleStatements(queueCount: number): Promise<{ statements: number; rounds: number }> {
    const queues = Object.fromEntries(Array.from({ length: queueCount }, (_, index) => [`app.queue-${String(index)}`, index < 2 ? { pool: "heavy" } : {}]));
    const config = createConfig({ pollIntervalMs: 50, queues, pools: { heavy: { concurrency: 1 } } });
    const database = await createTestDatabase(config.modules);
    const handlers = Object.fromEntries(Object.keys(queues).map((queue) => [queue, defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) })]));
    let statements = 0;
    const counted = new Set(["select", "insert", "update", "delete", "execute", "transaction"]);
    const db = new Proxy(database.db, {
      get(target, property) {
        const value: unknown = Reflect.get(target, property, target);
        if (typeof value !== "function") return value;
        return (...args: unknown[]): unknown => {
          if (typeof property === "string" && counted.has(property)) statements += 1;
          return (value as (...inner: unknown[]) => unknown).apply(target, args);
        };
      },
    });
    const controller = new AbortController();
    const worker = runJobWorker({ db, config, handlers, signal: controller.signal, logger: silentLogger, workerId: "test" });
    try {
      // The first round also checks schedule health and prunes: count from a later round on.
      await delay(150);
      const before = statements;
      const startedAt = Date.now();
      await delay(400);
      return { statements: statements - before, rounds: Math.ceil((Date.now() - startedAt) / 50) };
    } finally {
      controller.abort();
      await worker;
      await database.close();
    }
  }

  it("sends one statement a round, with 3 queues and with 30", async () => {
    // A slow machine runs fewer rounds, never more statements in each.
    for (const queueCount of [3, 30]) {
      const idle = await countIdleStatements(queueCount);
      expect(idle.statements, `${String(queueCount)} queues`).toBeGreaterThanOrEqual(2);
      expect(idle.statements, `${String(queueCount)} queues`).toBeLessThanOrEqual(idle.rounds + 1);
    }
  });
});

describe("runJobWorker during a database outage", () => {
  let database: TestDatabase;
  let config: SoftureConfig;

  const handlers = {
    "ai.reply": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) }),
    "mail.send": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) }),
  };

  afterEach(async () => {
    await database.close();
  });

  async function runOutage(options: { error: Error; outageMs: number; databaseOutageToleranceMs?: number }): Promise<LoggedLine[]> {
    config = createConfig(FAST);
    database = await createTestDatabase(config.modules);
    const switchable = createSwitchableDatabase(database.db);
    const logger = createFieldLogger();
    const controller = new AbortController();
    switchable.fail(options.error);
    const worker = runJobWorker({
      db: switchable.db,
      config,
      handlers,
      signal: controller.signal,
      logger,
      workerId: "test",
      ...(options.databaseOutageToleranceMs === undefined ? {} : { databaseOutageToleranceMs: options.databaseOutageToleranceMs }),
    });
    await delay(options.outageMs);
    switchable.fail(undefined);
    await delay(200);
    controller.abort();
    await worker;
    return logger.lines;
  }

  function claimFailures(lines: readonly LoggedLine[]): LoggedLine[] {
    return lines.filter((line) => line.message === "could not claim jobs");
  }

  it("logs a short outage as info, claims once per round and says when the database is back", async () => {
    const lines = await runOutage({ error: sqlError("57P01"), outageMs: 300 });

    expect(lines.filter((line) => line.level !== "info")).toEqual([]);
    const failures = claimFailures(lines);
    expect(failures.length).toBeGreaterThanOrEqual(2);
    // The round's one read fails before any queue is claimed.
    expect(new Set(failures.map((line) => line.fields?.queue))).toEqual(new Set([undefined]));
    expect(failures[0]?.fields?.outageMs).toBe(0);
    const recovered = lines.filter((line) => line.message === "database reachable again");
    expect(recovered).toHaveLength(1);
    expect(recovered[0]?.fields?.outageMs).toBeGreaterThanOrEqual(250);
    expect(lines.findIndex((line) => line.message === "database reachable again")).toBeGreaterThan(lines.indexOf(failures.at(-1) as LoggedLine));
  });

  it("logs an outage that outlasts the tolerance as error", async () => {
    const lines = await runOutage({ error: sqlError("57P03"), outageMs: 400, databaseOutageToleranceMs: 150 });

    const failures = claimFailures(lines);
    expect(failures.some((line) => line.level === "info")).toBe(true);
    const errors = failures.filter((line) => line.level === "error");
    expect(errors.length).toBeGreaterThanOrEqual(1);
    expect(errors.every((line) => typeof line.fields?.outageMs === "number" && line.fields.outageMs >= 150)).toBe(true);
  });

  it("logs every outage failure as error with a tolerance of 0", async () => {
    const lines = await runOutage({ error: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }), outageMs: 150, databaseOutageToleranceMs: 0 });

    const failures = claimFailures(lines);
    expect(failures.length).toBeGreaterThanOrEqual(1);
    expect(failures.every((line) => line.level === "error")).toBe(true);
  });

  it("logs any other database failure as error, once per round", async () => {
    const lines = await runOutage({ error: sqlError("42P01"), outageMs: 150 });

    const failures = claimFailures(lines);
    expect(failures.length).toBeGreaterThanOrEqual(2);
    expect(failures.every((line) => line.level === "error")).toBe(true);
    expect(lines.some((line) => line.message === "database reachable again")).toBe(false);
  });
});

describe("runJobWorkerProcess", () => {
  it("runs the worker on the given database, stops on the signal and exits 0", async () => {
    const config = createConfig(FAST);
    const database = await createTestDatabase(config.modules);
    try {
      const ctx = { db: database.db, clock: systemClock, config };
      const { id } = await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
      const controller = new AbortController();
      const handlers = { "ai.reply": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) }) };
      const exit = runJobWorkerProcess({ config, handlers, database: database.db, signal: controller.signal, logger: silentLogger });
      await waitFor(async () => (await getJob(ctx, id))?.status === "succeeded");
      controller.abort();
      expect(await exit).toBe(0);
      expect(process.exitCode).toBe(0);
    } finally {
      process.exitCode = undefined;
      await database.close();
    }
  });

  it("exits 1 without a database or when the worker cannot start", async () => {
    const logger = createRecordingLogger();
    const config = { ...createConfig(), database: null };
    const handlers = { "ai.reply": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) }) };
    try {
      expect(await runJobWorkerProcess({ config, handlers, logger })).toBe(1);
      expect(logger.lines).toEqual(["error: the config has no database; set database.url in softure.config"]);
      const withDatabase = createConfig();
      const database = await createTestDatabase(withDatabase.modules);
      try {
        expect(await runJobWorkerProcess({ config: withDatabase, handlers: {}, logger, database: database.db })).toBe(1);
      } finally {
        await database.close();
      }
    } finally {
      process.exitCode = undefined;
    }
  });
});

/** Holds the event loop for `ms`, as synchronous work in a handler or a starved CPU does. */
function holdEventLoop(ms: number): void {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    // Spin: nothing else on this thread runs meanwhile.
  }
}

describe("runJobWorker with a held event loop and heavy queues", () => {
  let database: TestDatabase;
  let config: SoftureConfig;
  let ctx: JobsContext;

  const HEAVY = { "video.render": { maxAttempts: 2, leaseSeconds: 60, concurrency: 1 } } satisfies JobsOptionsInput["queues"];

  async function setUp(options: Partial<JobsOptionsInput> = {}): Promise<void> {
    config = createConfig({ ...FAST, queues: HEAVY, ...options });
    database = await createTestDatabase(config.modules);
    ctx = { db: database.db, clock: systemClock, config };
  }

  afterEach(async () => {
    await database.close();
  });

  it("keeps a job whose event loop was held past its lease, and records its success", async () => {
    await setUp();
    let offsetMs = 0;
    const clock = { now: () => new Date(Date.now() + offsetMs) };
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    const handlers = {
      "video.render": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          await delay(100);
          // The loop is held for longer than the whole lease: every beat in it is missed.
          offsetMs = 61_000;
          holdEventLoop(150);
          await delay(150);
          return signal.aborted ? err("app.aborted") : ok();
        },
      }),
    };
    const logger = createFieldLogger();
    const { id } = await enqueueJob(ctx, { queue: "video.render", payload: {} });
    const worker = runJobWorker({ db: database.db, config, clock, handlers, signal: controller.signal, logger, heartbeatMs: 40 });
    await waitFor(async () => (await getJob(ctx, id))?.status === "succeeded");
    controller.abort();
    await worker;

    expect(handlerSignal?.aborted).toBe(false);
    expect(await getJob(ctx, id)).toMatchObject({ status: "succeeded", attempts: 1 });
    const late = logger.lines.find((line) => line.message === "job lease extended after its worker was held; its handler goes on");
    expect(late).toMatchObject({ level: "warn", fields: { queue: "video.render", jobId: id } });
    expect(Number(late?.fields?.lateMs)).toBeGreaterThanOrEqual(1000);
    expect(logger.lines.map((line) => line.message)).not.toContain("job lease ran out while it could not be extended; its handler is aborted");
  });

  it("aborts a job held past its lease when another claim took it meanwhile", async () => {
    await setUp();
    let offsetMs = 0;
    const clock = { now: () => new Date(Date.now() + offsetMs) };
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    let jobId = "";
    const handlers = {
      "video.render": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          await database.client.query("UPDATE jobs.jobs SET claim_token = gen_random_uuid(), locked_by = 'other' WHERE id = $1", [jobId]);
          offsetMs = 61_000;
          holdEventLoop(150);
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return ok();
        },
      }),
    };
    const logger = createRecordingLogger();
    jobId = (await enqueueJob(ctx, { queue: "video.render", payload: {} })).id;
    const worker = runJobWorker({ db: database.db, config, clock, handlers, signal: controller.signal, logger, heartbeatMs: 40 });
    await waitFor(() => Promise.resolve(handlerSignal?.aborted === true));
    controller.abort();
    await worker;

    expect(logger.lines).toContain("warn: job lease lost; its handler is aborted");
    expect(await getJob(ctx, jobId)).toMatchObject({ status: "running", lockedBy: "other" });
  });

  it("aborts a job held past its lease when the late extension fails", async () => {
    await setUp();
    let offsetMs = 0;
    const clock = { now: () => new Date(Date.now() + offsetMs) };
    const switchable = createSwitchableDatabase(database.db);
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    const handlers = {
      "video.render": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          // The loop is held past the lease and the database is gone when it comes back: nobody can say the job is
          // still this worker's.
          switchable.fail(sqlError("57P01"));
          offsetMs = 61_000;
          holdEventLoop(150);
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return ok();
        },
      }),
    };
    const logger = createRecordingLogger();
    await enqueueJob(ctx, { queue: "video.render", payload: {} });
    const worker = runJobWorker({ db: switchable.db, config, clock, handlers, signal: controller.signal, logger, heartbeatMs: 40, workerId: "test" });
    await waitFor(() => Promise.resolve(handlerSignal?.aborted === true));
    switchable.fail(undefined);
    controller.abort();
    await worker;

    expect(logger.lines).toContain("info: could not extend a job lease");
    expect(logger.lines).toContain("warn: job lease ran out while it could not be extended; its handler is aborted");
  });

  it("retries a failed extension within a second instead of waiting a whole beat", async () => {
    await setUp({ shutdownGraceMs: 50 });
    const switchable = createSwitchableDatabase(database.db);
    const controller = new AbortController();
    let handlerSignal: AbortSignal | undefined;
    const handlers = {
      "video.render": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          handlerSignal = signal;
          await new Promise((resolve) => signal.addEventListener("abort", resolve));
          return ok();
        },
      }),
    };
    const timed: { message: string; at: number }[] = [];
    const record = (message: string) => timed.push({ message, at: performance.now() });
    const logger: JobsLogger = { info: record, warn: record, error: record };
    const { id } = await enqueueJob(ctx, { queue: "video.render", payload: {} });
    const worker = runJobWorker({ db: switchable.db, config, handlers, signal: controller.signal, logger, heartbeatMs: 3000, workerId: "test" });
    await waitFor(() => Promise.resolve(handlerSignal !== undefined));
    const before = (await getJob(ctx, id))?.lockedUntil?.getTime() ?? 0;

    // The first beat (at 3 s) fails; the database is back right after it.
    switchable.fail(sqlError("57P01"));
    await waitFor(() => Promise.resolve(timed.some((line) => line.message === "could not extend a job lease")), 6000);
    const failedAt = performance.now();
    switchable.fail(undefined);
    await waitFor(async () => ((await getJob(ctx, id))?.lockedUntil?.getTime() ?? 0) > before, 6000);
    const extendedAt = performance.now();
    controller.abort();
    await worker;

    expect(extendedAt - failedAt).toBeLessThan(2000);
    expect(handlerSignal?.aborted).toBe(true);
  }, 15_000);

  it("extends the lease every heartbeatSeconds of the queue", async () => {
    await setUp({ queues: { "video.render": { ...HEAVY["video.render"], heartbeatSeconds: 1 } } });
    const controller = new AbortController();
    let lockedUntil: Date | null | undefined;
    const handlers = {
      "video.render": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { job }) => {
          await delay(1400);
          lockedUntil = (await getJob(ctx, job.id))?.lockedUntil;
          return ok();
        },
      }),
    };
    const { id } = await enqueueJob(ctx, { queue: "video.render", payload: {} });
    const claimedAt = Date.now();
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger: silentLogger });
    await waitFor(async () => (await getJob(ctx, id))?.status === "succeeded");
    controller.abort();
    await worker;
    // A third of the 60 s lease would not have beaten yet; the 1 s beat moved it.
    expect(lockedUntil?.getTime()).toBeGreaterThan(claimedAt + 60_000 + 500);
  });

  it("ignores an extension that answers after the job succeeded, granted or failed", async () => {
    await setUp();
    const switchable = createSwitchableDatabase(database.db);
    const hangable = createHangableDatabase(switchable.db);
    const controller = new AbortController();
    const handlers = {
      "video.render": defineJobHandler({
        payload: z.object({}),
        run: async () => {
          // A beat goes out and hangs; the handler ends while it is still unanswered.
          hangable.hang(true);
          await delay(120);
          return ok();
        },
      }),
    };
    const logger = createRecordingLogger();
    const { id } = await enqueueJob(ctx, { queue: "video.render", payload: {} });
    const worker = runJobWorker({ db: hangable.db, config, handlers, signal: controller.signal, logger, heartbeatMs: 40 });
    await waitFor(async () => (await getJob(ctx, id))?.status === "succeeded");
    // The first held beat is answered "lost" (the job is no longer running), a later one fails.
    switchable.fail(sqlError("57P01"));
    hangable.hang(false);
    await delay(100);
    switchable.fail(undefined);
    controller.abort();
    await worker;

    expect(logger.lines.filter((line) => line.includes("lease"))).toEqual([]);
    expect(await getJob(ctx, id)).toMatchObject({ status: "succeeded", attempts: 1 });
  });

  it("hands a release queue's job back at once on stop while a wait queue gets its grace period", async () => {
    await setUp({
      shutdownGraceMs: 5000,
      queues: { "video.render": { ...HEAVY["video.render"], shutdown: "release" }, "ai.reply": { maxAttempts: 3 } },
    });
    const controller = new AbortController();
    let renderSignal: AbortSignal | undefined;
    let isReplyStarted = false;
    const handlers = {
      "video.render": defineJobHandler({
        payload: z.object({}),
        run: async (_payload, { signal }) => {
          renderSignal = signal;
          // As a handler that awaits a child process does: the abort rejects with an AbortError.
          await new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason as Error)));
          return ok();
        },
      }),
      "ai.reply": defineJobHandler({
        payload: z.object({}),
        run: async () => {
          isReplyStarted = true;
          await delay(300);
          return ok();
        },
      }),
    };
    const logger = createRecordingLogger();
    const render = await enqueueJob(ctx, { queue: "video.render", payload: {} });
    const reply = await enqueueJob(ctx, { queue: "ai.reply", payload: {} });
    const worker = runJobWorker({ db: database.db, config, handlers, signal: controller.signal, logger });
    await waitFor(() => Promise.resolve(renderSignal !== undefined && isReplyStarted));
    const stoppedAt = performance.now();
    controller.abort();
    await waitFor(async () => (await getJob(ctx, render.id))?.status === "pending", 1000);
    const handedBackMs = performance.now() - stoppedAt;
    await worker;

    expect(handedBackMs).toBeLessThan(300);
    expect(renderSignal?.aborted).toBe(true);
    expect(await getJob(ctx, render.id)).toMatchObject({ status: "pending", attempts: 0, lockedBy: null, lastError: null });
    expect(await getJob(ctx, reply.id)).toMatchObject({ status: "succeeded" });
    expect(logger.lines).toContain("info: job handed back for the next worker");
    expect(logger.lines).toContain("warn: job handler stopped after the worker took its job back");
    expect(logger.lines.filter((line) => line.startsWith("error:"))).toEqual([]);
  });
});

describe("jobs queue options for heavy jobs", () => {
  it("refuses heartbeatSeconds above half of the lease", () => {
    expect(() => createConfig({ queues: { "video.render": { leaseSeconds: 60, heartbeatSeconds: 31 } } })).toThrow(/heartbeatSeconds/);
    expect(() => createConfig({ queues: { "video.render": { leaseSeconds: 60, heartbeatSeconds: 30 } } })).not.toThrow();
  });
});
