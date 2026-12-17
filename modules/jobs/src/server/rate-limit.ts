// Pacing of claims (`rateLimit`), shared by every worker: a gap between two claims, a rolling cap per period, or both,
// for the whole queue (the key '') or for every rate key on its own (`perKey`). A claim locks the key's `rate_gates`
// row with SKIP LOCKED, so two workers never spend the same budget and a key another worker holds is passed over.
import type { Queryable } from "@softure-ai/db";
import { and, asc, eq, gt, lte, or, sql } from "drizzle-orm";
import type { JobQueueRateLimit } from "../options.js";
import { jobs, rateClaims, rateGates, type JobRow } from "../schema.js";

/** The key every job of a queue without `perKey` is paced under. */
export const QUEUE_RATE_KEY = "";

export interface ClaimPacedInput {
  readonly queue: string;
  readonly rateLimit: JobQueueRateLimit;
  /** At most this many jobs over every key. */
  readonly limit: number;
  readonly now: Date;
  /** In [0, 1): the jitter of the gap. */
  readonly random: () => number;
  /** Claims up to `limit` due jobs of the queue, only of `rateKey` when it is not null. */
  readonly claim: (db: Queryable, input: { readonly rateKey: string | null; readonly limit: number }) => Promise<JobRow[]>;
}

/**
 * Claims due jobs within the queue's pacing. `db` must be a transaction: the gate rows stay locked until it ends. Keys
 * are tried oldest due job first, only those whose gap has passed and whose cap is not spent.
 */
export async function claimPaced(db: Queryable, input: ClaimPacedInput): Promise<JobRow[]> {
  const { rateLimit } = input;
  const keys = rateLimit.perKey ? await findOpenKeys(db, input) : [QUEUE_RATE_KEY];
  const claimed: JobRow[] = [];
  for (const key of keys) {
    const remaining = input.limit - claimed.length;
    if (remaining <= 0) break;
    claimed.push(...(await claimKey(db, input, key, remaining)));
  }
  return claimed;
}

async function claimKey(db: Queryable, input: ClaimPacedInput, rateKey: string, remaining: number): Promise<JobRow[]> {
  const { queue, rateLimit, now } = input;
  const gate = await lockGate(db, queue, rateKey, now);
  if (gate === null) return [];
  if (rateLimit.minGapMs !== undefined && gate.nextAllowedAt !== null && gate.nextAllowedAt.getTime() > now.getTime()) return [];

  let allowed = rateLimit.minGapMs === undefined ? remaining : Math.min(remaining, 1);
  const windowStart = getWindowStart(rateLimit, now);
  if (rateLimit.max !== undefined && windowStart !== null) {
    const keyClaims = and(eq(rateClaims.queue, queue), eq(rateClaims.rateKey, rateKey));
    await db.delete(rateClaims).where(and(keyClaims, lte(rateClaims.claimedAt, windowStart)));
    const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(rateClaims).where(and(keyClaims, gt(rateClaims.claimedAt, windowStart)));
    allowed = Math.min(allowed, rateLimit.max - (row?.count ?? 0));
  }
  if (allowed <= 0) return [];

  const claimed = await input.claim(db, { rateKey: rateLimit.perKey ? rateKey : null, limit: allowed });
  if (claimed.length === 0) return claimed;
  if (rateLimit.minGapMs !== undefined) {
    const gapMs = rateLimit.minGapMs + Math.floor(clampUnit(input.random()) * rateLimit.jitterMs);
    await db
      .update(rateGates)
      .set({ nextAllowedAt: new Date(now.getTime() + gapMs), updatedAt: now })
      .where(and(eq(rateGates.queue, queue), eq(rateGates.rateKey, rateKey)));
  }
  if (rateLimit.max !== undefined) {
    await db.insert(rateClaims).values(claimed.map(() => ({ queue, rateKey, claimedAt: now })));
  }
  return claimed;
}

/** The key's gate row, locked for the caller's transaction; null while another worker holds it. */
async function lockGate(db: Queryable, queue: string, rateKey: string, now: Date): Promise<{ readonly nextAllowedAt: Date | null } | null> {
  await db.insert(rateGates).values({ queue, rateKey, updatedAt: now }).onConflictDoNothing();
  const [row] = await db
    .select({ nextAllowedAt: rateGates.nextAllowedAt })
    .from(rateGates)
    .where(and(eq(rateGates.queue, queue), eq(rateGates.rateKey, rateKey)))
    .for("update", { skipLocked: true });
  return row ?? null;
}

/** Up to `limit` keys with due jobs and an open budget, oldest due job first. */
async function findOpenKeys(db: Queryable, input: ClaimPacedInput): Promise<string[]> {
  const { queue, rateLimit, now } = input;
  const windowStart = getWindowStart(rateLimit, now);
  const isGapOpen =
    rateLimit.minGapMs === undefined
      ? sql`true`
      : sql`NOT EXISTS (SELECT 1 FROM ${rateGates} WHERE ${rateGates.queue} = ${queue} AND ${rateGates.rateKey} = ${jobs.rateKey} AND ${rateGates.nextAllowedAt} > ${now})`;
  const isCapOpen =
    rateLimit.max === undefined || windowStart === null
      ? sql`true`
      : sql`(SELECT count(*) FROM ${rateClaims} WHERE ${rateClaims.queue} = ${queue} AND ${rateClaims.rateKey} = ${jobs.rateKey} AND ${rateClaims.claimedAt} > ${windowStart}) < ${rateLimit.max}`;
  const rows = await db
    .select({ rateKey: jobs.rateKey })
    .from(jobs)
    .where(and(eq(jobs.queue, queue), isDue(now)))
    .groupBy(jobs.rateKey)
    .having(and(isGapOpen, isCapOpen))
    .orderBy(asc(sql`min(${jobs.runAt})`), asc(jobs.rateKey))
    .limit(input.limit);
  return rows.map((row) => row.rateKey);
}

/** A job a claim may take now: pending and due, or running with an ended lease, attempts left and no cancel asked. */
export function isDue(now: Date) {
  return or(
    and(eq(jobs.status, "pending"), lte(jobs.runAt, now)),
    and(eq(jobs.status, "running"), lte(jobs.lockedUntil, now), sql`${jobs.attempts} < ${jobs.maxAttempts}`, sql`${jobs.cancelRequestedAt} IS NULL`),
  );
}

function getWindowStart(rateLimit: JobQueueRateLimit, now: Date): Date | null {
  return rateLimit.perSeconds === undefined ? null : new Date(now.getTime() - rateLimit.perSeconds * 1000);
}

function clampUnit(value: number): number {
  return Number.isFinite(value) ? Math.min(Math.max(value, 0), 1 - Number.EPSILON) : 0;
}
