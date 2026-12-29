// `whileRunning: "follow-up"`: a dedup key held by a running job queues one follow-up behind it instead of joining a
// job that may already have read its input.
import { claimJobs, completeJob, enqueueJob, enqueueJobs, getJob } from "@softure-ai/jobs/server";
import { listJobs } from "@softure-ai/jobs/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestJobs, type TestJobs } from "./support.js";

const KEY = "index:account-1";

describe("enqueueJob whileRunning follow-up", () => {
  let test: TestJobs;

  beforeEach(async () => {
    test = await createTestJobs();
  });
  afterEach(async () => {
    await test.database.close();
  });

  async function enqueueFollowUp(n: number) {
    return enqueueJob(test.ctx, { queue: "ai.reply", payload: { n }, dedupKey: KEY, whileRunning: "follow-up" });
  }

  async function claimOne() {
    const [claimed] = await claimJobs(test.ctx, { queue: "ai.reply", limit: 1, workerId: "worker" });
    if (claimed === undefined) throw new Error("no job to claim");
    return claimed;
  }

  it("joins a pending job with the key", async () => {
    const first = await enqueueFollowUp(1);
    const second = await enqueueFollowUp(2);
    expect(second).toEqual({ id: first.id, isDuplicate: true });
    expect(await listJobs(test.database.db)).toHaveLength(1);
  });

  it("queues one follow-up behind a running job, which later calls join", async () => {
    const first = await enqueueFollowUp(1);
    await claimOne();
    const followUp = await enqueueFollowUp(2);
    const joined = await enqueueFollowUp(3);
    expect(followUp.isDuplicate).toBe(false);
    expect(followUp.id).not.toBe(first.id);
    expect(joined).toEqual({ id: followUp.id, isDuplicate: true });
    expect(await getJob(test.ctx, followUp.id)).toMatchObject({ status: "pending", dedupKey: `next:${KEY}`, payload: { n: 2 } });
  });

  it("writes a job without a key while the key and its follow-up both run", async () => {
    await enqueueFollowUp(1);
    await claimOne();
    await enqueueFollowUp(2);
    await claimOne();
    const third = await enqueueFollowUp(3);
    expect(third.isDuplicate).toBe(false);
    expect(await getJob(test.ctx, third.id)).toMatchObject({ status: "pending", dedupKey: null, payload: { n: 3 } });
  });

  it("uses the key again once its running job finished", async () => {
    await enqueueFollowUp(1);
    const claimed = await claimOne();
    expect(await completeJob(test.ctx, claimed, { kind: "succeeded" })).toBe(true);
    const next = await enqueueFollowUp(2);
    expect(next.isDuplicate).toBe(false);
    expect(await getJob(test.ctx, next.id)).toMatchObject({ status: "pending", dedupKey: KEY });
  });

  it("hashes the follow-up key of a long dedup key so it fits", async () => {
    const longKey = "k".repeat(200);
    await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, dedupKey: longKey, whileRunning: "follow-up" });
    await claimOne();
    const followUp = await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, dedupKey: longKey, whileRunning: "follow-up" });
    const job = await getJob(test.ctx, followUp.id);
    expect(job?.dedupKey).toMatch(/^next:[0-9a-f]{64}$/);
  });

  it("still joins a running job by default", async () => {
    const first = await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, dedupKey: KEY });
    await claimOne();
    expect(await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, dedupKey: KEY })).toEqual({ id: first.id, isDuplicate: true });
    expect(await enqueueJob(test.ctx, { queue: "ai.reply", payload: {}, dedupKey: KEY, whileRunning: "join" })).toEqual({ id: first.id, isDuplicate: true });
  });

  it.each([
    ["without a dedup key", { queue: "ai.reply", payload: {}, whileRunning: "follow-up" as const }, "whileRunning needs a dedupKey"],
    ["an unknown value", { queue: "ai.reply", payload: {}, dedupKey: KEY, whileRunning: "wait" as never }, "whileRunning"],
  ])("refuses %s", async (_case, input, message) => {
    await expect(enqueueJob(test.ctx, input)).rejects.toThrow(message);
  });

  it("is refused by enqueueJobs, which writes nothing", async () => {
    await expect(enqueueJobs(test.ctx, [{ queue: "ai.reply", payload: {}, dedupKey: KEY, whileRunning: "follow-up" }])).rejects.toThrow(
      'entry 0 (queue "ai.reply"): enqueueJobs does not take whileRunning "follow-up"',
    );
    expect(await listJobs(test.database.db)).toEqual([]);
  });
});
