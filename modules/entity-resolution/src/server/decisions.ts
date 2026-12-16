// Decisions a person (or the app) makes on the ledger: undo an attach or a merge, accept or reject a review item,
// re-check a rejected pair, mark a key as a shared platform.
import { err, ok, type Err, type Ok } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { sql } from "drizzle-orm";
import { normaliseKey, type RawKey } from "../keys.js";
import { mergeEntities, rejectPair } from "./merge.js";
import {
  createEntity,
  getEntityResolutionOptions,
  lockResolution,
  orderBySeniority,
  orderPair,
  resolveActiveEntity,
  toTimestamp,
  writeLog,
  type EntityResolutionContext,
} from "./store.js";

export interface DecisionInput {
  /** Who decided (an account id), stored on the ledger row. */
  readonly actor?: string;
}

/** What `undoMerge` restored. */
export interface UndoResult {
  /** The ledger row of the undo. */
  readonly logId: string;
  /** The entity the observations went back to (the absorbed one of a merge, a new one for an attach). */
  readonly restoredEntityId: string;
  /** The entity they came out of, as it is now. */
  readonly fromEntityId: string;
  readonly movedObservationIds: readonly string[];
}

type UndoError = "entity-resolution.not_found" | "entity-resolution.already_undone" | "entity-resolution.not_undoable";

/**
 * Reverts one `merge` or `attach` row. A merge re-activates the absorbed entity and moves back the observations it
 * brought, from wherever later merges took them; observations attached to the survivor afterwards stay. An attach
 * moves its observation into a new entity. Either way the pair is remembered as rejected, so matching does not undo
 * the undo.
 */
export async function undoMerge(ctx: EntityResolutionContext, logId: string, input: DecisionInput = {}): Promise<Ok<UndoResult> | Err<UndoError>> {
  return ctx.db.transaction(async (tx: Queryable): Promise<Ok<UndoResult> | Err<UndoError>> => {
    await lockResolution(tx);
    const found = await tx.execute<{ action: string; entity_id: string; other_entity_id: string | null; observation_id: string | null; details: { movedObservationIds?: string[] }; undone_at: unknown }>(sql`
      select action, entity_id, other_entity_id, observation_id, details, undone_at from entity_resolution.match_log where id = ${logId} for update
    `);
    const row = found.rows[0];
    if (row === undefined) return err("entity-resolution.not_found");
    if (row.undone_at !== null) return err("entity-resolution.already_undone");
    const now = toTimestamp(ctx.clock.now());

    let restoredEntityId: string;
    let movedIds: string[];
    if (row.action === "merge" && row.other_entity_id !== null) {
      restoredEntityId = row.other_entity_id;
      await tx.execute(sql`update entity_resolution.entities set status = 'active', merged_into = null, updated_at = ${now} where id = ${restoredEntityId}`);
      const ids = row.details.movedObservationIds ?? [];
      movedIds = ids.length === 0 ? [] : await moveObservations(tx, ids, restoredEntityId, now);
    } else if (row.action === "attach" && row.observation_id !== null) {
      const observation = await tx.execute<{ name: string | null }>(sql`select name from entity_resolution.observations where id = ${row.observation_id}`);
      if (observation.rows[0] === undefined) return err("entity-resolution.not_found");
      restoredEntityId = await createEntity(ctx, tx, observation.rows[0].name);
      movedIds = await moveObservations(tx, [row.observation_id], restoredEntityId, now);
    } else {
      return err("entity-resolution.not_undoable");
    }

    const fromEntityId = (await resolveActiveEntity(tx, row.entity_id)) ?? row.entity_id;
    if (fromEntityId !== restoredEntityId) {
      await rejectPair(ctx, tx, { entityId: fromEntityId, otherEntityId: restoredEntityId, method: "human", reason: "undone", actor: input.actor ?? null });
    }
    const undoId = await writeLog(ctx, tx, {
      action: "undo",
      method: "human",
      entityId: fromEntityId,
      otherEntityId: restoredEntityId,
      actor: input.actor ?? null,
      details: { undoes: logId, movedObservationIds: movedIds },
    });
    await tx.execute(sql`update entity_resolution.match_log set undone_at = ${now}, undone_by = ${undoId} where id = ${logId}`);
    return ok({ logId: undoId, restoredEntityId, fromEntityId, movedObservationIds: movedIds });
  });
}

async function moveObservations(tx: Queryable, ids: readonly string[], entityId: string, now: ReturnType<typeof toTimestamp>): Promise<string[]> {
  const moved = await tx.execute<{ id: string }>(sql`
    update entity_resolution.observations set entity_id = ${entityId}, updated_at = ${now}
    where id in (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )})
    returning id
  `);
  return moved.rows.map((movedRow) => movedRow.id);
}

type ReviewError = "entity-resolution.not_found" | "entity-resolution.review_closed";

async function openReview(tx: Queryable, reviewId: string): Promise<Ok<{ left: string; right: string; score: number }> | Err<ReviewError>> {
  const found = await tx.execute<{ entity_a: string; entity_b: string; score: number; status: string }>(sql`
    select entity_a, entity_b, score, status from entity_resolution.review_items where id = ${reviewId} for update
  `);
  const row = found.rows[0];
  if (row === undefined) return err("entity-resolution.not_found");
  if (row.status !== "open") return err("entity-resolution.review_closed");
  const left = await resolveActiveEntity(tx, row.entity_a);
  const right = await resolveActiveEntity(tx, row.entity_b);
  if (left === null || right === null) return err("entity-resolution.not_found");
  return ok({ left, right, score: Number(row.score) });
}

/** A person says the pair is the same: the older entity absorbs the other. Returns the merge's ledger row id. */
export async function acceptReview(ctx: EntityResolutionContext, reviewId: string, input: DecisionInput = {}): Promise<Ok<{ readonly logId: string | null }> | Err<ReviewError>> {
  return ctx.db.transaction(async (tx: Queryable) => {
    await lockResolution(tx);
    const review = await openReview(tx, reviewId);
    if (!review.ok) return review;
    const now = toTimestamp(ctx.clock.now());
    await tx.execute(sql`update entity_resolution.review_items set status = 'accepted', decided_at = ${now}, decided_by = ${input.actor ?? null} where id = ${reviewId}`);
    const { left, right, score } = review.value;
    if (left === right) return ok({ logId: null });
    const [survivorId, absorbedId] = await orderBySeniority(tx, left, right);
    const logId = await mergeEntities(ctx, tx, { survivorId, absorbedId, method: "human", score, reason: "accepted in review", actor: input.actor ?? null });
    return ok({ logId });
  });
}

/** A person says the pair is different: it is remembered and never proposed again unless re-checked. */
export async function rejectReview(ctx: EntityResolutionContext, reviewId: string, input: DecisionInput = {}): Promise<Ok<{ readonly logId: string | null }> | Err<ReviewError>> {
  return ctx.db.transaction(async (tx: Queryable) => {
    await lockResolution(tx);
    const review = await openReview(tx, reviewId);
    if (!review.ok) return review;
    const { left, right, score } = review.value;
    const now = toTimestamp(ctx.clock.now());
    await tx.execute(sql`update entity_resolution.review_items set status = 'rejected', decided_at = ${now}, decided_by = ${input.actor ?? null} where id = ${reviewId}`);
    if (left === right) return ok({ logId: null });
    const logId = await rejectPair(ctx, tx, { entityId: left, otherEntityId: right, method: "human", score, reason: "rejected in review", actor: input.actor ?? null });
    return ok({ logId });
  });
}

/** Forgets that two entities were found different, so the next match or dedupe may propose them again. */
export async function recheckPair(ctx: EntityResolutionContext, entityId: string, otherEntityId: string, input: DecisionInput = {}): Promise<Ok<{ readonly removed: boolean }>> {
  return ctx.db.transaction(async (tx: Queryable) => {
    await lockResolution(tx);
    const [a, b] = orderPair(entityId, otherEntityId);
    const removed = await tx.execute(sql`delete from entity_resolution.rejected_pairs where entity_a = ${a} and entity_b = ${b} returning entity_a`);
    if (removed.rows.length > 0) await writeLog(ctx, tx, { action: "recheck", method: "human", entityId, otherEntityId, actor: input.actor ?? null });
    return ok({ removed: removed.rows.length > 0 });
  });
}

/**
 * Marks a key as shared by several real things (a booking portal's domain, a franchise's central phone): from now on
 * it never attaches, merges or finds candidates. Entities it already merged stay; `resplitEntity` takes them apart.
 */
export async function markPlatformKey(ctx: EntityResolutionContext, key: RawKey & { readonly note?: string }): Promise<Ok<{ readonly type: string; readonly value: string }> | Err<"entity-resolution.invalid_key">> {
  const normalised = normaliseKey(key, { defaultCountry: getEntityResolutionOptions(ctx.config).defaultCountry });
  if (normalised === null) return err("entity-resolution.invalid_key");
  await ctx.db.execute(sql`
    insert into entity_resolution.platform_keys (type, value, note, created_at)
    values (${normalised.type}, ${normalised.value}, ${key.note?.slice(0, 500) ?? null}, ${toTimestamp(ctx.clock.now())})
    on conflict (type, value) do update set note = excluded.note
  `);
  return ok(normalised);
}

/** Removes a key marked at runtime; keys from `platformKeys` in the options stay. */
export async function unmarkPlatformKey(ctx: EntityResolutionContext, key: RawKey): Promise<Ok<{ readonly removed: boolean }>> {
  const normalised = normaliseKey(key, { defaultCountry: getEntityResolutionOptions(ctx.config).defaultCountry });
  if (normalised === null) return ok({ removed: false });
  const removed = await ctx.db.execute(sql`delete from entity_resolution.platform_keys where type = ${normalised.type} and value = ${normalised.value} returning type`);
  return ok({ removed: removed.rows.length > 0 });
}
