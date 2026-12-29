// Enqueueing: one row in `jobs.jobs`, written through the caller's `db`, so inside its transaction the job exists
// exactly when the caller's own change commits.
import { and, eq, inArray, sql } from "drizzle-orm";
import { jobs } from "../schema.js";
import type { JobsContext } from "./context.js";
import { buildDedupKey, MAX_DEDUP_KEY_LENGTH } from "./dedup-key.js";
import type { JobQueueOptions } from "../options.js";
import { getJobsOptions, getQueue } from "./options.js";

const MAX_OWNER_ID_LENGTH = 200;
const MAX_RATE_KEY_LENGTH = 200;
/** The shape of a queue name: `app`, `schedule`, `manual`, `webhook.stripe`. */
const ORIGIN = /^[a-z][a-z0-9_.-]{0,62}$/;
const DEFAULT_ORIGIN = "app";
const MAX_DELAY_SECONDS = 365 * 24 * 60 * 60;
/** A dedup key can free up between the insert and the lookup (the live job finished); then the insert runs again. */
const MAX_DEDUP_ROUNDS = 3;

export interface EnqueueJobInput {
  /** A queue defined in `jobs({ queues })`. */
  readonly queue: string;
  /**
   * JSON data for the handler, `{}` when there is none; it is stored as `jsonb`, so a `Date` comes back as its ISO
   * string. Keep personal data out: ids, not names or e-mail addresses.
   */
  readonly payload: unknown;
  /** When the job becomes due; default now. Not together with `delaySeconds`. */
  readonly runAt?: Date;
  /** Seconds from now until the job is due. */
  readonly delaySeconds?: number;
  /**
   * While a pending or running job of this queue has the same key, no second one is enqueued: the call returns the
   * existing job's id with `isDuplicate: true`. A finished job frees its key. 1 to 200 characters; build a key made
   * of a list with `buildDedupKey`, which hashes it when it would not fit.
   */
  readonly dedupKey?: string;
  /**
   * What a call does while a running job holds `dedupKey`. `"join"` (default) returns the running job. `"follow-up"`
   * queues one job behind it under the key `next:<dedupKey>` (hashed when it would not fit), which later calls join,
   * so input written after the running job read its own is still processed; a pending job is always joined. While
   * the key and its follow-up both run, the job is written without a key. Needs `dedupKey`; not in `enqueueJobs`.
   */
  readonly whileRunning?: "join" | "follow-up";
  /**
   * The key the queue's `rateLimit` paces the job under when it has `perKey: true` (a mailbox id, a host): every key
   * gets its own gap and cap; jobs without a key share one. 1 to 200 characters. Stored and ignored on a queue without
   * `perKey`, so the configuration can turn it on later.
   */
  readonly rateKey?: string;
  /** Overrides the queue's `maxAttempts` for this job. */
  readonly maxAttempts?: number;
  /**
   * What started the job, kept with it and its runs: default `app`. The schedule's runs are `schedule`,
   * `runScheduleNow`'s `manual`; an app names its own (`webhook.stripe`). Lowercase, the shape of a queue name.
   */
  readonly origin?: string;
  /**
   * The user the job belongs to, e.g. the signed-in user's id: that user can then follow it with `getOwnJob` and the
   * status route (`createJobStatusRoute`). 1 to 200 characters. A `dedupKey` matches across owners: put the owner in
   * the key when two owners must never share a job.
   */
  readonly ownerId?: string;
}

export interface EnqueuedJob {
  readonly id: string;
  /** True when a live job with the same `dedupKey` already existed and no new one was written. */
  readonly isDuplicate: boolean;
}

/**
 * Enqueues a job. Pass a transaction as `ctx.db` to enqueue together with the change that needs it:
 *
 *   await db.transaction(async (tx) => {
 *     await tx.insert(messages).values(message);
 *     await enqueueJob({ ...ctx, db: tx }, { queue: "ai.reply", payload: { messageId: message.id }, dedupKey: message.id });
 *   });
 *
 * Throws on an unknown queue or an invalid option (a bug in the caller); database failures propagate.
 */
export async function enqueueJob(ctx: JobsContext, input: EnqueueJobInput): Promise<EnqueuedJob> {
  const queue = getQueue(getJobsOptions(ctx.config), input.queue);
  checkInput(input, "enqueueJob");
  const values = buildJobRow(input, queue.maxAttempts, ctx.clock.now());

  if (input.dedupKey === undefined) {
    const [row] = await ctx.db.insert(jobs).values(values).returning();
    return { id: requireId(row?.id), isDuplicate: false };
  }

  if (input.whileRunning === "follow-up") return enqueueWithFollowUp(ctx, values, input.dedupKey);

  for (let round = 0; round < MAX_DEDUP_ROUNDS; round += 1) {
    const [inserted] = await ctx.db.insert(jobs).values(values).onConflictDoNothing(LIVE_DEDUP_CONFLICT).returning();
    if (inserted !== undefined) return { id: inserted.id.toString(), isDuplicate: false };

    const [existing] = await ctx.db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.queue, input.queue), eq(jobs.dedupKey, input.dedupKey), inArray(jobs.status, ["pending", "running"])))
      .limit(1);
    if (existing !== undefined) return { id: existing.id.toString(), isDuplicate: true };
  }
  throw new Error(`@softure-ai/jobs: enqueueJob could not settle dedup key on queue "${input.queue}"; the live job kept changing`);
}

/** The key of the job queued behind a running job that holds `dedupKey` (`whileRunning: "follow-up"`). */
function toFollowUpKey(dedupKey: string): string {
  return buildDedupKey("next", [dedupKey]);
}

/**
 * `whileRunning: "follow-up"`: joins a pending job holding the key or its follow-up key, otherwise writes the job under
 * the first of the two that no running job holds, and without a key when both run. Joining a pending job is safe (it
 * has not started); joining a running one is what this avoids. A conflict on insert lost a race: read again.
 */
async function enqueueWithFollowUp(ctx: JobsContext, values: ReturnType<typeof buildJobRow>, dedupKey: string): Promise<EnqueuedJob> {
  const keys = [dedupKey, toFollowUpKey(dedupKey)];
  for (let round = 0; round < MAX_DEDUP_ROUNDS; round += 1) {
    const live = await ctx.db
      .select({ id: jobs.id, status: jobs.status, dedupKey: jobs.dedupKey })
      .from(jobs)
      .where(and(eq(jobs.queue, values.queue), inArray(jobs.dedupKey, keys), inArray(jobs.status, ["pending", "running"])));
    const pending = live.find((job) => job.status === "pending");
    if (pending !== undefined) return { id: pending.id.toString(), isDuplicate: true };
    const freeKey = keys.find((key) => !live.some((job) => job.dedupKey === key));
    if (freeKey === undefined) {
      const [row] = await ctx.db.insert(jobs).values({ ...values, dedupKey: null }).returning();
      return { id: requireId(row?.id), isDuplicate: false };
    }
    const [inserted] = await ctx.db.insert(jobs).values({ ...values, dedupKey: freeKey }).onConflictDoNothing(LIVE_DEDUP_CONFLICT).returning();
    if (inserted !== undefined) return { id: inserted.id.toString(), isDuplicate: false };
  }
  throw new Error(`@softure-ai/jobs: enqueueJob could not settle dedup key on queue "${values.queue}"; the live job kept changing`);
}

/** The most entries one `enqueueJobs` call takes. */
export const MAX_ENQUEUE_BATCH = 500;

/**
 * Enqueues many jobs at once: what one `enqueueJob` call per entry would store and answer, in input order, sent as one
 * `INSERT ... VALUES` (plus one read of the live jobs behind the batch's dedup keys when some of them are taken), so
 * the statements do not grow with the batch. Entries of one batch with the same queue and dedup key resolve to one
 * job: the first entry's values are written, the later ones answer its id with `isDuplicate: true`.
 *
 * Every entry is checked before anything is written; a bad entry throws, naming its index, and nothing is queued. Up
 * to `MAX_ENQUEUE_BATCH` entries a call; split a longer list yourself, inside one transaction when it must land
 * together. Pass a transaction as `ctx.db` to queue the batch with the caller's change, as with `enqueueJob`.
 */
export async function enqueueJobs(ctx: JobsContext, inputs: readonly EnqueueJobInput[]): Promise<EnqueuedJob[]> {
  if (inputs.length > MAX_ENQUEUE_BATCH) {
    throw new RangeError(`@softure-ai/jobs: enqueueJobs takes at most ${String(MAX_ENQUEUE_BATCH)} jobs a call, got ${String(inputs.length)}`);
  }
  const options = getJobsOptions(ctx.config);
  const now = ctx.clock.now();
  const rows = inputs.map((input, index) => {
    const label = `entry ${String(index)}`;
    let queue: JobQueueOptions;
    try {
      queue = getQueue(options, input.queue);
    } catch (error) {
      throw relabel(error, label);
    }
    checkInput(input, "enqueueJobs", `${label} (queue "${input.queue}")`);
    return buildJobRow(input, queue.maxAttempts, now);
  });

  const answers: (EnqueuedJob | undefined)[] = new Array<EnqueuedJob | undefined>(inputs.length).fill(undefined);
  // The first entry of each queue and dedup key owns the job; later entries with the same pair answer its id.
  const owners = new Map<string, number>();
  const followers: { readonly index: number; readonly owner: number }[] = [];
  let pending: number[] = [];
  rows.forEach((row, index) => {
    if (row.dedupKey === null) {
      pending.push(index);
      return;
    }
    const pair = toPairKey(row.queue, row.dedupKey);
    const owner = owners.get(pair);
    if (owner === undefined) {
      owners.set(pair, index);
      pending.push(index);
    } else {
      followers.push({ index, owner });
    }
  });

  for (let round = 0; round < MAX_DEDUP_ROUNDS && pending.length > 0; round += 1) {
    pending = await enqueueRound(ctx, rows, pending, answers);
  }
  if (pending.length > 0) {
    const first = rows[pending[0] ?? 0];
    throw new Error(`@softure-ai/jobs: enqueueJobs could not settle dedup key on queue "${first?.queue ?? ""}"; the live job kept changing`);
  }
  for (const { index, owner } of followers) {
    const ownerAnswer = answers[owner];
    if (ownerAnswer === undefined) throw new Error("@softure-ai/jobs: enqueueJobs lost the answer of a dedup key");
    answers[index] = { id: ownerAnswer.id, isDuplicate: true };
  }
  return answers.map((answer) => {
    if (answer === undefined) throw new Error("@softure-ai/jobs: enqueueJobs left an entry without an answer");
    return answer;
  });
}

type JobRow = ReturnType<typeof buildJobRow>;

/**
 * One insert of the pending entries and, when some keys were taken, one read of their live jobs. Fills `answers` and
 * returns the entries whose live job finished in between, for the next round.
 */
async function enqueueRound(ctx: JobsContext, rows: readonly JobRow[], pending: readonly number[], answers: (EnqueuedJob | undefined)[]): Promise<number[]> {
  const inserted = await ctx.db
    .insert(jobs)
    .values(pending.map((index) => rowAt(rows, index)))
    .onConflictDoNothing(LIVE_DEDUP_CONFLICT)
    .returning({ id: jobs.id, queue: jobs.queue, dedupKey: jobs.dedupKey });

  const insertedByPair = new Map<string, bigint>();
  // Within one `INSERT ... VALUES` the ids are drawn in row order, so the rows without a key, by ascending id, are the
  // entries without a key in input order.
  const unkeyedIds: bigint[] = [];
  for (const row of inserted) {
    if (row.dedupKey === null) unkeyedIds.push(row.id);
    else insertedByPair.set(toPairKey(row.queue, row.dedupKey), row.id);
  }
  unkeyedIds.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

  const taken: number[] = [];
  let unkeyed = 0;
  for (const index of pending) {
    const row = rowAt(rows, index);
    if (row.dedupKey === null) {
      answers[index] = { id: requireId(unkeyedIds[unkeyed]), isDuplicate: false };
      unkeyed += 1;
      continue;
    }
    const id = insertedByPair.get(toPairKey(row.queue, row.dedupKey));
    if (id === undefined) taken.push(index);
    else answers[index] = { id: id.toString(), isDuplicate: false };
  }
  if (taken.length === 0) return [];

  const takenRows = taken.map((index) => rowAt(rows, index));
  const live = await ctx.db
    .select({ id: jobs.id, queue: jobs.queue, dedupKey: jobs.dedupKey })
    .from(jobs)
    .where(
      and(
        inArray(jobs.queue, [...new Set(takenRows.map((row) => row.queue))]),
        inArray(jobs.dedupKey, [...new Set(takenRows.map((row) => row.dedupKey ?? ""))]),
        inArray(jobs.status, ["pending", "running"]),
      ),
    );
  const liveByPair = new Map(live.map((row) => [toPairKey(row.queue, row.dedupKey ?? ""), row.id]));
  const freed: number[] = [];
  for (const index of taken) {
    const row = rowAt(rows, index);
    const id = liveByPair.get(toPairKey(row.queue, row.dedupKey ?? ""));
    if (id === undefined) freed.push(index);
    else answers[index] = { id: id.toString(), isDuplicate: true };
  }
  return freed;
}

/** The partial unique index on `(queue, dedup_key)`: a live job holds its key. */
const LIVE_DEDUP_CONFLICT = {
  target: [jobs.queue, jobs.dedupKey],
  where: sql`dedup_key is not null and status in ('pending', 'running')`,
};

function buildJobRow(input: EnqueueJobInput, queueMaxAttempts: number, now: Date) {
  return {
    queue: input.queue,
    payload: input.payload,
    status: "pending" as const,
    attempts: 0,
    maxAttempts: input.maxAttempts ?? queueMaxAttempts,
    runAt: input.runAt ?? new Date(now.getTime() + (input.delaySeconds ?? 0) * 1000),
    dedupKey: input.dedupKey ?? null,
    rateKey: input.rateKey ?? "",
    origin: input.origin ?? DEFAULT_ORIGIN,
    ownerId: input.ownerId ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

function rowAt(rows: readonly JobRow[], index: number): JobRow {
  const row = rows[index];
  if (row === undefined) throw new Error(`@softure-ai/jobs: enqueueJobs has no entry ${String(index)}`);
  return row;
}

function toPairKey(queue: string, dedupKey: string): string {
  return JSON.stringify([queue, dedupKey]);
}

/** The same error, its message naming the batch entry it came from. */
function relabel(error: unknown, label: string): unknown {
  if (!(error instanceof Error)) return error;
  const prefix = "@softure-ai/jobs: ";
  const message = error.message.startsWith(prefix) ? error.message.slice(prefix.length) : error.message;
  return error instanceof RangeError ? new RangeError(`${prefix}${label}: ${message}`) : new Error(`${prefix}${label}: ${message}`);
}

function checkInput(input: EnqueueJobInput, operation: string, entry?: string): void {
  const fail = (message: string, isRange: boolean): never => {
    const text = `@softure-ai/jobs: ${entry === undefined ? "" : `${entry}: `}${message}`;
    throw isRange ? new RangeError(text) : new Error(text);
  };
  if (input.runAt !== undefined && input.delaySeconds !== undefined) {
    fail(`${operation} takes runAt or delaySeconds, not both`, false);
  }
  if (input.runAt !== undefined && Number.isNaN(input.runAt.getTime())) {
    fail(`${operation} runAt is an invalid date`, true);
  }
  if (input.delaySeconds !== undefined && !(input.delaySeconds >= 0 && input.delaySeconds <= MAX_DELAY_SECONDS)) {
    fail(`${operation} delaySeconds must be between 0 and ${String(MAX_DELAY_SECONDS)}`, true);
  }
  if (input.dedupKey !== undefined && (input.dedupKey.length === 0 || input.dedupKey.length > MAX_DEDUP_KEY_LENGTH)) {
    fail(`a dedup key must have 1 to ${String(MAX_DEDUP_KEY_LENGTH)} characters`, true);
  }
  if (input.whileRunning !== undefined && input.whileRunning !== "join" && input.whileRunning !== "follow-up") {
    fail(`${operation} whileRunning must be "join" or "follow-up"`, true);
  }
  if (input.whileRunning === "follow-up" && operation === "enqueueJobs") {
    fail(`enqueueJobs does not take whileRunning "follow-up"; call enqueueJob for that entry`, true);
  }
  if (input.whileRunning === "follow-up" && input.dedupKey === undefined) {
    fail(`${operation} whileRunning needs a dedupKey`, true);
  }
  if (input.rateKey !== undefined && (input.rateKey.length === 0 || input.rateKey.length > MAX_RATE_KEY_LENGTH)) {
    fail(`${operation} rateKey must have 1 to ${String(MAX_RATE_KEY_LENGTH)} characters`, true);
  }
  if (input.maxAttempts !== undefined && !(Number.isInteger(input.maxAttempts) && input.maxAttempts >= 1 && input.maxAttempts <= 1000)) {
    fail(`${operation} maxAttempts must be an integer from 1 to 1000`, true);
  }
  if (input.origin !== undefined && !ORIGIN.test(input.origin)) {
    fail(`${operation} origin must be lowercase letters, digits, '_', '.' or '-', starting with a letter, at most 63 characters`, true);
  }
  if (input.ownerId !== undefined && (input.ownerId.length === 0 || input.ownerId.length > MAX_OWNER_ID_LENGTH)) {
    fail(`${operation} ownerId must have 1 to ${String(MAX_OWNER_ID_LENGTH)} characters`, true);
  }
  if (input.payload === undefined || input.payload === null) {
    fail(`${operation} needs a payload; pass {} for a job without data`, false);
  }
}

function requireId(id: bigint | undefined): string {
  if (id === undefined) throw new Error("@softure-ai/jobs: the insert returned no id");
  return id.toString();
}
