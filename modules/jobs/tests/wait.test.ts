// `waitForJob`: a caller that enqueued a job reads it until it ends, with a step that starts short and grows.
import { claimJobs, completeJob, enqueueJob, waitForJob, type JobsContext } from "@softure-ai/jobs/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestJobs, type TestJobs } from "./support.js";

/** The context with its reads counted, and a hook run after each read. */
function countReads(ctx: JobsContext, afterRead: (reads: number) => Promise<void> = () => Promise.resolve()): { ctx: JobsContext; reads: () => number } {
  let reads = 0;
  const db = new Proxy(ctx.db, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (property !== "select" || typeof value !== "function") return value;
      return (...args: unknown[]): unknown => {
        reads += 1;
        const current = reads;
        const query: unknown = (value as (...inner: unknown[]) => unknown).apply(target, args);
        // After this read's row was fetched, and before the next one: schedule the hook behind the query's own await.
        void Promise.resolve().then(() => afterRead(current));
        return query;
      };
    },
  });
  return { ctx: { ...ctx, db }, reads: () => reads };
}

describe("waitForJob", () => {
  let test: TestJobs;

  beforeEach(async () => {
    test = await createTestJobs();
  });

  afterEach(async () => {
    await test.database.close();
  });

  async function finish(queue: string, kind: "succeeded" | "failed"): Promise<void> {
    const [claimed] = await claimJobs(test.ctx, { queue, limit: 1, workerId: "test" });
    if (claimed === undefined) throw new Error("no job to finish");
    await completeJob(test.ctx, claimed, kind === "succeeded" ? { kind: "succeeded", resultRef: "result-1" } : { kind: "failed", error: "app.broken" });
  }

  it("answers a job that already ended with one read", async () => {
    const { id } = await enqueueJob(test.ctx, { queue: "mail.send", payload: {} });
    await finish("mail.send", "succeeded");
    const counted = countReads(test.ctx);

    const outcome = await waitForJob(counted.ctx, id, { timeoutMs: 5000 });

    expect(outcome).toMatchObject({ kind: "ended", job: { id, status: "succeeded", resultRef: "result-1" } });
    expect(counted.reads()).toBe(1);
  });

  it("reads until the job ends and answers a failure with its code", async () => {
    const { id } = await enqueueJob(test.ctx, { queue: "mail.send", payload: {} });
    // The job ends between the third and the fourth read.
    const counted = countReads(test.ctx, async (reads) => {
      if (reads === 3) await finish("mail.send", "failed");
    });

    const outcome = await waitForJob(counted.ctx, id, { timeoutMs: 5000, intervalMs: 5, maxIntervalMs: 20 });

    expect(outcome).toMatchObject({ kind: "ended", job: { id, status: "failed", lastError: "app.broken" } });
    expect(counted.reads()).toBe(4);
  });

  it("answers gone for a job that is not there", async () => {
    expect(await waitForJob(test.ctx, "999999", { timeoutMs: 5000 })).toEqual({ kind: "gone" });
    expect(await waitForJob(test.ctx, "not-an-id", { timeoutMs: 5000 })).toEqual({ kind: "gone" });
  });

  it("answers timeout with the job as last read, after at least one read", async () => {
    const { id } = await enqueueJob(test.ctx, { queue: "mail.send", payload: {} });
    const counted = countReads(test.ctx);

    expect(await waitForJob(counted.ctx, id, { timeoutMs: 0 })).toMatchObject({ kind: "timeout", job: { id, status: "pending" } });
    expect(counted.reads()).toBe(1);
    expect(await waitForJob(test.ctx, id, { timeoutMs: 30, intervalMs: 10 })).toMatchObject({ kind: "timeout", job: { id, status: "pending" } });
  });

  it("grows its step, so a long wait reads a bounded number of times", async () => {
    const { id } = await enqueueJob(test.ctx, { queue: "mail.send", payload: {} });
    const counted = countReads(test.ctx);

    await waitForJob(counted.ctx, id, { timeoutMs: 300, intervalMs: 10, maxIntervalMs: 100 });

    // Steps 10, 12.5, 15.6, ... reach 100 after 11 reads (368 ms summed), so 300 ms hold at most 12 reads; a constant
    // 10 ms step would read 30 times.
    expect(counted.reads()).toBeGreaterThanOrEqual(3);
    expect(counted.reads()).toBeLessThanOrEqual(12);
  });

  it("stops waiting when its signal aborts", async () => {
    const { id } = await enqueueJob(test.ctx, { queue: "mail.send", payload: {} });
    const controller = new AbortController();
    const counted = countReads(test.ctx, (reads) => {
      if (reads === 1) controller.abort();
      return Promise.resolve();
    });

    const outcome = await waitForJob(counted.ctx, id, { timeoutMs: 60_000, intervalMs: 20_000, signal: controller.signal });

    expect(outcome).toMatchObject({ kind: "timeout", job: { id, status: "pending" } });
    expect(counted.reads()).toBeLessThanOrEqual(2);
  });

  it("refuses a negative or non-finite time and a step under a millisecond", async () => {
    await expect(waitForJob(test.ctx, "1", { timeoutMs: -1 })).rejects.toThrow(RangeError);
    await expect(waitForJob(test.ctx, "1", { timeoutMs: Number.NaN })).rejects.toThrow("timeoutMs must be a finite number");
    await expect(waitForJob(test.ctx, "1", { timeoutMs: 10, intervalMs: 0 })).rejects.toThrow("intervalMs must be at least 1");
    await expect(waitForJob(test.ctx, "1", { timeoutMs: 10, maxIntervalMs: Number.POSITIVE_INFINITY })).rejects.toThrow(RangeError);
  });
});
