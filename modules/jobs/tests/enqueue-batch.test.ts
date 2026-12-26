// Enqueueing many jobs at once: the same rows and answers as one call per entry, in a fixed number of statements.
import { countStatements } from "@softure-ai/db/testing";
import { jobsTable, type Job } from "@softure-ai/jobs";
import { enqueueJob, enqueueJobs, MAX_ENQUEUE_BATCH, type EnqueueJobInput, type JobsContext } from "@softure-ai/jobs/server";
import { listJobs } from "@softure-ai/jobs/testing";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPostgresJobs, isPostgresRequired, POSTGRES_ADMIN_URL } from "./postgres.js";
import { createTestJobs, NOW, type TestJobs } from "./support.js";

const MIXED_BATCH: readonly EnqueueJobInput[] = [
  { queue: "ai.reply", payload: { n: 1 } },
  { queue: "ai.reply", payload: { n: 2 }, dedupKey: "row-1", ownerId: "user-1" },
  { queue: "mail.send", payload: { n: 3 }, dedupKey: "row-1", origin: "sweep", rateKey: "host-a" },
  { queue: "ai.reply", payload: { n: 4 }, delaySeconds: 30, maxAttempts: 9 },
  { queue: "ai.reply", payload: { n: 5 }, dedupKey: "row-1" },
  { queue: "mail.send", payload: { n: 6 }, runAt: new Date("2026-09-16T08:00:00Z") },
  { queue: "ai.reply", payload: { n: 7 }, dedupKey: "row-2" },
];

/** A job row without its id, which differs between two databases. */
function withoutId(job: Job): Omit<Job, "id"> {
  return Object.fromEntries(Object.entries(job).filter(([key]) => key !== "id")) as Omit<Job, "id">;
}

/** The answers with each id replaced by the index of the first answer that carries it: ids differ between databases. */
function withIdPositions(answers: readonly { id: string; isDuplicate: boolean }[]): { job: number; isDuplicate: boolean }[] {
  return answers.map((answer) => ({ job: answers.findIndex((other) => other.id === answer.id), isDuplicate: answer.isDuplicate }));
}

async function enqueueOneByOne(ctx: JobsContext, inputs: readonly EnqueueJobInput[]): Promise<{ id: string; isDuplicate: boolean }[]> {
  const answers = [];
  for (const input of inputs) answers.push(await enqueueJob(ctx, input));
  return answers;
}

describe("enqueueJobs", () => {
  let test: TestJobs;
  let reference: TestJobs;

  beforeEach(async () => {
    test = await createTestJobs();
    reference = await createTestJobs();
  });
  afterEach(async () => {
    await test.database.close();
    await reference.database.close();
  });

  it("stores the rows and answers of one enqueueJob call per entry, in input order", async () => {
    const batched = await enqueueJobs(test.ctx, MIXED_BATCH);
    const single = await enqueueOneByOne(reference.ctx, MIXED_BATCH);

    expect((await listJobs(test.database.db)).map(withoutId)).toEqual((await listJobs(reference.database.db)).map(withoutId));
    expect(withIdPositions(batched)).toEqual(withIdPositions(single));
    expect(withIdPositions(batched)).toEqual([
      { job: 0, isDuplicate: false },
      { job: 1, isDuplicate: false },
      { job: 2, isDuplicate: false },
      { job: 3, isDuplicate: false },
      { job: 1, isDuplicate: true },
      { job: 5, isDuplicate: false },
      { job: 6, isDuplicate: false },
    ]);
    const stored = await listJobs(test.database.db);
    expect(batched.map((answer) => stored.find((job) => job.id === answer.id)?.payload)).toEqual([
      { n: 1 },
      { n: 2 },
      { n: 3 },
      { n: 4 },
      { n: 2 },
      { n: 6 },
      { n: 7 },
    ]);
  });

  it("returns the live job for a key that is already queued, and writes a new one once that job finished", async () => {
    const live = await enqueueJob(test.ctx, { queue: "ai.reply", payload: { n: 0 }, dedupKey: "row-1" });
    const finished = await enqueueJob(test.ctx, { queue: "ai.reply", payload: { n: 0 }, dedupKey: "row-9" });
    await test.database.db.update(jobsTable).set({ status: "succeeded", finishedAt: NOW }).where(eq(jobsTable.id, BigInt(finished.id)));

    const answers = await enqueueJobs(test.ctx, [
      { queue: "ai.reply", payload: { n: 1 }, dedupKey: "row-1" },
      { queue: "ai.reply", payload: { n: 2 }, dedupKey: "row-9" },
      { queue: "ai.reply", payload: { n: 3 } },
    ]);

    expect(answers[0]).toEqual({ id: live.id, isDuplicate: true });
    expect(answers[1]?.isDuplicate).toBe(false);
    expect(answers[1]?.id).not.toBe(finished.id);
    expect(answers[2]?.isDuplicate).toBe(false);
    expect((await listJobs(test.database.db)).map((job) => job.payload)).toEqual([{ n: 0 }, { n: 0 }, { n: 2 }, { n: 3 }]);
  });

  it("sends one statement for a batch of new jobs and two when some keys are live, whatever the batch size", async () => {
    const fresh = (count: number, prefix: string): EnqueueJobInput[] =>
      Array.from({ length: count }, (_, index) => ({ queue: "ai.reply", payload: { index }, dedupKey: `${prefix}-${String(index)}` }));

    expect(await countStatements(test.database, () => enqueueJobs(test.ctx, fresh(3, "a")))).toBe(1);
    expect(await countStatements(test.database, () => enqueueJobs(test.ctx, fresh(MAX_ENQUEUE_BATCH, "b")))).toBe(1);
    expect(await countStatements(test.database, () => enqueueJobs(test.ctx, [...fresh(3, "a"), ...fresh(200, "c")]))).toBe(2);
    expect(await countStatements(test.database, () => enqueueJobs(test.ctx, fresh(MAX_ENQUEUE_BATCH, "b")))).toBe(2);
    expect(await countStatements(test.database, () => enqueueJobs(test.ctx, []))).toBe(0);
    expect(await enqueueJobs(test.ctx, [])).toEqual([]);
    expect(await listJobs(test.database.db)).toHaveLength(3 + MAX_ENQUEUE_BATCH + 200);
  });

  it("writes the batch with the caller's transaction, and not at all when it rolls back", async () => {
    await test.database.db
      .transaction(async (tx) => {
        await enqueueJobs({ ...test.ctx, db: tx }, MIXED_BATCH);
        throw new Error("the caller's write failed");
      })
      .catch(() => undefined);
    expect(await listJobs(test.database.db)).toEqual([]);

    await test.database.db.transaction(async (tx) => {
      await enqueueJobs({ ...test.ctx, db: tx }, MIXED_BATCH);
    });
    expect(await listJobs(test.database.db)).toHaveLength(6);
  });

  it.each([
    ["an unknown queue", { queue: "ai.unknown", payload: {} }, 'entry 1: unknown queue "ai.unknown"'],
    ["both runAt and delaySeconds", { queue: "ai.reply", payload: {}, runAt: NOW, delaySeconds: 1 }, "entry 1 (queue \"ai.reply\"): enqueueJobs takes runAt or delaySeconds"],
    ["an empty dedup key", { queue: "ai.reply", payload: {}, dedupKey: "" }, "entry 1 (queue \"ai.reply\"): a dedup key"],
    ["zero attempts", { queue: "ai.reply", payload: {}, maxAttempts: 0 }, "entry 1 (queue \"ai.reply\"): enqueueJobs maxAttempts"],
    ["a null payload", { queue: "ai.reply", payload: null }, "entry 1 (queue \"ai.reply\"): enqueueJobs needs a payload"],
  ])("refuses %s before writing any entry", async (_case, input, message) => {
    const batch = [{ queue: "ai.reply", payload: { n: 0 } }, input];
    let failure: unknown;
    const statements = await countStatements(test.database, () =>
      enqueueJobs(test.ctx, batch).catch((error: unknown) => {
        failure = error;
      }),
    );
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain(message);
    expect(statements).toBe(0);
    expect(await listJobs(test.database.db)).toEqual([]);
  });

  it(`refuses more than ${String(MAX_ENQUEUE_BATCH)} entries`, async () => {
    const batch = Array.from({ length: MAX_ENQUEUE_BATCH + 1 }, () => ({ queue: "ai.reply", payload: {} }));
    await expect(enqueueJobs(test.ctx, batch)).rejects.toThrow(`at most ${String(MAX_ENQUEUE_BATCH)} jobs`);
    expect(await listJobs(test.database.db)).toEqual([]);
  });
});

describe.runIf(POSTGRES_ADMIN_URL !== undefined || isPostgresRequired)("enqueueJobs on Postgres", () => {
  it("stores the rows and answers of one enqueueJob call per entry, with live keys and in a transaction", async () => {
    const batched = await createPostgresJobs();
    const single = await createPostgresJobs();
    try {
      const seed: EnqueueJobInput = { queue: "ai.reply", payload: { n: 0 }, dedupKey: "row-2" };
      await enqueueJob(batched.ctx, seed);
      await enqueueJob(single.ctx, seed);

      const answers = await batched.handle.db.transaction((tx) => enqueueJobs({ ...batched.ctx, db: tx }, MIXED_BATCH));
      const expected = await single.handle.db.transaction((tx) => enqueueOneByOne({ ...single.ctx, db: tx }, MIXED_BATCH));

      expect(withIdPositions(answers)).toEqual(withIdPositions(expected));
      expect(answers[6]?.isDuplicate).toBe(true);
      expect((await listJobs(batched.handle.db)).map(withoutId)).toEqual((await listJobs(single.handle.db)).map(withoutId));
    } finally {
      await batched.close();
      await single.close();
    }
  });
});
