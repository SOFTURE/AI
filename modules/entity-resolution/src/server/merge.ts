// The writes that change which observations belong together: merging two entities, remembering a pair as different
// and queueing a pair for a person. Each runs inside the caller's locked transaction and writes its ledger row.
import type { Queryable } from "@softure-ai/db";
import { sql } from "drizzle-orm";
import type { MatchMethod } from "../contract.js";
import { orderPair, toTimestamp, writeLog, type EntityResolutionContext } from "./store.js";

export interface MergeInput {
  readonly survivorId: string;
  readonly absorbedId: string;
  readonly method: MatchMethod;
  readonly score?: number | null;
  readonly reason?: string | null;
  readonly actor?: string | null;
}

/**
 * Moves every observation of `absorbedId` to `survivorId` and marks it merged. Its rejected pairs are copied to the
 * survivor (kept on the absorbed one, so an undo restores them), its open review items move to the survivor. The
 * ledger row lists the moved observations, which is what `undoMerge` restores. Returns the ledger row id.
 */
export async function mergeEntities(ctx: EntityResolutionContext, tx: Queryable, input: MergeInput): Promise<string> {
  const { survivorId, absorbedId } = input;
  const now = toTimestamp(ctx.clock.now());
  const moved = await tx.execute<{ id: string }>(sql`
    update entity_resolution.observations set entity_id = ${survivorId}, updated_at = ${now}
    where entity_id = ${absorbedId}
    returning id
  `);
  await tx.execute(sql`
    update entity_resolution.entities set status = 'merged', merged_into = ${survivorId}, updated_at = ${now} where id = ${absorbedId}
  `);
  await tx.execute(sql`
    update entity_resolution.entities survivor set name = absorbed.name, updated_at = ${now}
    from entity_resolution.entities absorbed
    where survivor.id = ${survivorId} and absorbed.id = ${absorbedId} and survivor.name is null
  `);
  await tx.execute(sql`
    insert into entity_resolution.rejected_pairs (entity_a, entity_b, method, reason, created_at)
    select least(${survivorId}::uuid, other), greatest(${survivorId}::uuid, other), method, reason, created_at
    from (
      select case when entity_a = ${absorbedId} then entity_b else entity_a end as other, method, reason, created_at
      from entity_resolution.rejected_pairs where entity_a = ${absorbedId} or entity_b = ${absorbedId}
    ) pairs
    where other <> ${survivorId}
    on conflict do nothing
  `);
  await moveOpenReviews(ctx, tx, survivorId, absorbedId);
  return writeLog(ctx, tx, {
    action: "merge",
    method: input.method,
    entityId: survivorId,
    otherEntityId: absorbedId,
    score: input.score ?? null,
    reason: input.reason ?? null,
    actor: input.actor ?? null,
    details: { movedObservationIds: moved.rows.map((row) => row.id) },
  });
}

async function moveOpenReviews(ctx: EntityResolutionContext, tx: Queryable, survivorId: string, absorbedId: string): Promise<void> {
  const now = toTimestamp(ctx.clock.now());
  const stale = await tx.execute<{ other: string; score: number; reason: string; created_at: unknown }>(sql`
    update entity_resolution.review_items set status = 'stale', decided_at = ${now}
    where status = 'open' and (entity_a = ${absorbedId} or entity_b = ${absorbedId})
    returning case when entity_a = ${absorbedId} then entity_b else entity_a end as other, score, reason, created_at
  `);
  for (const row of stale.rows) {
    if (row.other === survivorId) continue;
    const [a, b] = orderPair(survivorId, row.other);
    await tx.execute(sql`
      insert into entity_resolution.review_items (entity_a, entity_b, score, reason, status, created_at)
      select ${a}, ${b}, ${row.score}, ${row.reason}, 'open', ${now}
      where not exists (select 1 from entity_resolution.rejected_pairs where entity_a = ${a} and entity_b = ${b})
      on conflict do nothing
    `);
  }
}

export interface PairDecision {
  readonly entityId: string;
  readonly otherEntityId: string;
  readonly method: MatchMethod;
  readonly score?: number | null;
  readonly reason?: string | null;
  readonly actor?: string | null;
}

/** Remembers the pair as different, closes its open review item and writes a `reject` row. Returns the row id. */
export async function rejectPair(ctx: EntityResolutionContext, tx: Queryable, input: PairDecision): Promise<string> {
  const [a, b] = orderPair(input.entityId, input.otherEntityId);
  const now = toTimestamp(ctx.clock.now());
  await tx.execute(sql`
    insert into entity_resolution.rejected_pairs (entity_a, entity_b, method, reason, created_at)
    values (${a}, ${b}, ${input.method}, ${input.reason ?? null}, ${now})
    on conflict (entity_a, entity_b) do update set method = excluded.method, reason = excluded.reason, created_at = excluded.created_at
  `);
  await tx.execute(sql`
    update entity_resolution.review_items set status = 'rejected', decided_at = ${now}, decided_by = ${input.actor ?? null}
    where entity_a = ${a} and entity_b = ${b} and status = 'open'
  `);
  return writeLog(ctx, tx, { action: "reject", ...input });
}

/** Puts the pair in the review queue unless it is open there already. Returns whether it was queued. */
export async function queueReview(ctx: EntityResolutionContext, tx: Queryable, input: { readonly entityId: string; readonly otherEntityId: string; readonly score: number; readonly reason: string }): Promise<boolean> {
  const [a, b] = orderPair(input.entityId, input.otherEntityId);
  const result = await tx.execute<{ id: string }>(sql`
    insert into entity_resolution.review_items (entity_a, entity_b, score, reason, status, created_at)
    values (${a}, ${b}, ${input.score}, ${input.reason.slice(0, 2000) || "review"}, 'open', ${toTimestamp(ctx.clock.now())})
    on conflict do nothing
    returning id
  `);
  if (result.rows.length === 0) return false;
  await writeLog(ctx, tx, { action: "review", method: "rule", entityId: input.entityId, otherEntityId: input.otherEntityId, score: input.score, reason: input.reason });
  return true;
}
