// Steering single jobs and the upkeep functions: cancel, retry, prune, stats.
import { err, ok } from "@softure-ai/core";
import { defineJobHandler } from "@softure-ai/jobs";
import { cancelJob, claimJobs, completeJob, enqueueJob, extendJobLease, getJob, getJobs, getQueueStats, MAX_GET_JOBS, pruneJobs, retryJob } from "@softure-ai/jobs/server";
import { listJobs, runDueJobs } from "@softure-ai/jobs/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestJobs, NOW, SECOND_MS, type TestJobs } from "./support.js";

const DAY_MS = 24 * 60 * 60 * SECOND_MS;
const failing = { "mail.send": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(err("app.bounced")) }) };
const passing = { "ai.reply": defineJobHandler({ payload: z.object({}), run: () => Promise.resolve(ok()) }) };

/** The context with its `select` calls counted, to lock how many queries a read makes. */
function countSelects(ctx: TestJobs["ctx"]): TestJobs["ctx"] & { readonly selects: () => number } {
  let selects = 0;
  const select = ctx.db.select.bind(ctx.db);
  const db = new Proxy(ctx.db, {
    get: (target, key, receiver) =>
      key === "select"
        ? (...args: Parameters<typeof select>) => {
            selects += 1;
            return select(...args);
          }
        : (Reflect.get(target, key, receiver) as unknown),
  });
  return { ...ctx, db, selects: () => selects };
}

describe("job administration", () => {
  let test: TestJobs;

  beforeEach(async () => {
    test = await createTestJobs();
  });
  afterEach(async () => {
    await test.database.close();
  });

  it("cancels a pending job, and refuses a running one or an unknown id", async () => {
    const pending = await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    expect(await cancelJob(test.ctx, pending.id)).toMatchObject({ ok: true, value: { status: "cancelled", finishedAt: NOW } });

    const running = await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    await claimJobs(test.ctx, { queue: "ai.reply", limit: 1, workerId: "worker" });
    expect(await cancelJob(test.ctx, running.id)).toEqual(err("jobs.not_cancellable"));
    expect(await cancelJob(test.ctx, "999")).toEqual(err("jobs.not_found"));
    expect(await cancelJob(test.ctx, "not-an-id")).toEqual(err("jobs.not_found"));
    expect(await getJob(test.ctx, "99999999999999999999")).toBeNull();
  });

  it("reads many jobs in one query, by id, leaving out unknown and invalid ids", async () => {
    const first = await enqueueJob(test.ctx, { queue: "ai.reply", payload: { n: 1 } });
    const second = await enqueueJob(test.ctx, { queue: "mail.send", payload: { n: 2 } });
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: { n: 3 } });
    const counted = countSelects(test.ctx);

    const found = await getJobs(counted, [second.id, first.id, "999", "not-an-id", first.id]);

    expect(counted.selects()).toBe(1);
    expect([...found.keys()].sort()).toEqual([first.id, second.id].sort());
    expect(found.get(first.id)).toEqual(await getJob(test.ctx, first.id));
    expect(found.get(second.id)).toMatchObject({ queue: "mail.send", payload: { n: 2 }, status: "pending" });
  });

  it("reads no jobs without a query when no id is a job id, and refuses more than the limit", async () => {
    const counted = countSelects(test.ctx);

    expect((await getJobs(counted, [])).size).toBe(0);
    expect((await getJobs(counted, ["x", "-1", "99999999999999999999"])).size).toBe(0);
    expect(counted.selects()).toBe(0);
    expect(MAX_GET_JOBS).toBe(500);
    expect((await getJobs(test.ctx, Array.from({ length: MAX_GET_JOBS }, (_, index) => String(index + 1)))).size).toBe(0);
    await expect(getJobs(test.ctx, Array.from({ length: MAX_GET_JOBS + 1 }, (_, index) => String(index + 1)))).rejects.toThrow("@softure-ai/jobs: getJobs takes at most 500 ids, got 501");
  });

  it("runs a failed job again from scratch", async () => {
    const { id } = await enqueueJob(test.ctx, { queue: "mail.send", payload: {}, dedupKey: "mail-1" });
    await runDueJobs(test.ctx, { handlers: failing, random: () => 0 });
    test.clock.advance(SECOND_MS);

    expect(await retryJob(test.ctx, id)).toMatchObject({ ok: true, value: { status: "pending", attempts: 0, finishedAt: null, runAt: new Date(NOW.getTime() + SECOND_MS) } });
    expect(await retryJob(test.ctx, id)).toEqual(err("jobs.not_retryable"));
    expect(await retryJob(test.ctx, "0")).toEqual(err("jobs.not_found"));
  });

  it("refuses to retry a job while another live job has its dedup key", async () => {
    const { id } = await enqueueJob(test.ctx, { queue: "mail.send", payload: {}, dedupKey: "mail-1" });
    await runDueJobs(test.ctx, { handlers: failing, random: () => 0 });
    await enqueueJob(test.ctx, { queue: "mail.send", payload: {}, dedupKey: "mail-1" });
    expect(await retryJob(test.ctx, id)).toEqual(err("jobs.dedup_key_taken"));
  });

  it("prunes finished jobs past their retention and keeps the rest", async () => {
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    await enqueueJob(test.ctx, { queue: "mail.send", payload: {} });
    await runDueJobs(test.ctx, { handlers: { ...passing, ...failing }, random: () => 0 });
    const cancelled = await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, delaySeconds: 60 });
    await cancelJob(test.ctx, cancelled.id);
    const pending = await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, delaySeconds: (40 * DAY_MS) / SECOND_MS });

    test.clock.advance(7 * DAY_MS);
    expect(await pruneJobs(test.ctx)).toBe(0);
    test.clock.advance(SECOND_MS);
    expect(await pruneJobs(test.ctx)).toBe(2);
    expect((await listJobs(test.database.db)).map((job) => job.status)).toEqual(["failed", "pending"]);
    test.clock.advance(23 * DAY_MS);
    expect(await pruneJobs(test.ctx)).toBe(1);
    expect((await listJobs(test.database.db)).map((job) => job.id)).toEqual([pending.id]);
  });

  it("counts jobs per queue and status with the due backlog", async () => {
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    test.clock.advance(SECOND_MS);
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, delaySeconds: 60 });
    await test.database.client.query(
      "INSERT INTO jobs.jobs (queue, payload, status, attempts, max_attempts, run_at, created_at, updated_at) VALUES ('old.queue', '{}', 'pending', 0, 1, $1, $1, $1)",
      [NOW],
    );

    expect(await getQueueStats(test.ctx)).toEqual([
      { queue: "ai.reply", counts: { pending: 3, running: 0, succeeded: 0, failed: 0, cancelled: 0 }, due: 2, oldestDueAt: NOW, oldestRunningSince: null, schedule: null, pause: null, consecutiveFailures: 0 },
      { queue: "mail.send", counts: { pending: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0 }, due: 0, oldestDueAt: null, oldestRunningSince: null, schedule: null, pause: null, consecutiveFailures: 0 },
      { queue: "old.queue", counts: { pending: 1, running: 0, succeeded: 0, failed: 0, cancelled: 0 }, due: 1, oldestDueAt: NOW, oldestRunningSince: null, schedule: null, pause: null, consecutiveFailures: 0 },
    ]);
  });

  it("gives the claim time of the longest-running job per queue, which lease extensions do not move", async () => {
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {} });
    const [first] = await claimJobs(test.ctx, { queue: "ai.reply", workerId: "w1", limit: 1 });
    test.clock.advance(30 * SECOND_MS);
    await claimJobs(test.ctx, { queue: "ai.reply", workerId: "w1", limit: 1 });
    test.clock.advance(30 * SECOND_MS);
    expect(first).toBeDefined();
    if (first === undefined) return;
    expect(await extendJobLease(test.ctx, first)).toBe(true);

    const stats = await getQueueStats(test.ctx);
    expect(stats.map((row) => [row.queue, row.counts.running, row.oldestRunningSince])).toEqual([
      ["ai.reply", 2, NOW],
      ["mail.send", 0, null],
    ]);
  });

  it("forgets the running time once the job ends, and leaves a job claimed before the column with no time", async () => {
    await enqueueJob(test.ctx, { queue: "mail.send", payload: {} });
    const [claimed] = await claimJobs(test.ctx, { queue: "mail.send", workerId: "w1", limit: 1 });
    expect(claimed).toBeDefined();
    if (claimed === undefined) return;
    await completeJob(test.ctx, claimed, { kind: "succeeded" });
    await test.database.client.query(
      "INSERT INTO jobs.jobs (queue, payload, status, attempts, max_attempts, run_at, created_at, updated_at, locked_until, locked_by, claim_token) VALUES ('mail.send', '{}', 'running', 1, 1, $1, $1, $1, $1, 'w0', gen_random_uuid())",
      [NOW],
    );

    expect((await getQueueStats(test.ctx)).find((row) => row.queue === "mail.send")).toMatchObject({ counts: { running: 1, succeeded: 1 }, oldestRunningSince: null });
  });
});
