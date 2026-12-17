// Reads for the app and the admin page: an entity with its observations, the ledger, the review queue and the
// suspicious entities. No writes.
import type { Queryable } from "@softure-ai/db";
import { sql } from "drizzle-orm";
import type { Entity, MatchAction, MatchLogEntry, MatchMethod, Observation, ReviewItem, SuspiciousEntity } from "../contract.js";
import { getEntityResolutionOptions, getKeyId, joinValues, loadPlatformKeys, loadSides, toDate, type EntityResolutionContext } from "./store.js";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

function clampLimit(limit: number | undefined): number {
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit ?? DEFAULT_LIMIT)));
}

/** The entity with its observations (oldest first), or `null` for an unknown id. A merged entity has none. */
export async function getEntity(ctx: EntityResolutionContext, entityId: string): Promise<Entity | null> {
  const found = await ctx.db.execute<{ id: string; name: string | null; status: "active" | "merged"; merged_into: string | null; created_at: unknown }>(sql`
    select id, name, status, merged_into, created_at from entity_resolution.entities where id = ${entityId}
  `);
  const row = found.rows[0];
  if (row === undefined) return null;
  return { id: row.id, name: row.name, status: row.status, mergedInto: row.merged_into, createdAt: toDate(row.created_at), observations: await listObservations(ctx.db, entityId) };
}

async function listObservations(db: Queryable, entityId: string): Promise<Observation[]> {
  const rows = await db.execute<{
    id: string;
    source: string;
    external_id: string;
    entity_id: string;
    name: string | null;
    address: string | null;
    lat: number | null;
    lng: number | null;
    payload: Record<string, unknown>;
    observed_at: unknown;
  }>(sql`
    select id, source, external_id, entity_id, name, address, lat, lng, payload, observed_at
    from entity_resolution.observations where entity_id = ${entityId} order by seq
  `);
  if (rows.rows.length === 0) return [];
  const keys = await db.execute<{ observation_id: string; type: string; value: string }>(sql`
    select observation_id, type, value from entity_resolution.observation_keys
    where observation_id in (${joinValues(rows.rows.map((row) => row.id))}) order by type, value
  `);
  return rows.rows.map((row) => ({
    id: row.id,
    source: row.source,
    externalId: row.external_id,
    entityId: row.entity_id,
    name: row.name,
    address: row.address,
    point: row.lat === null || row.lng === null ? null : { lat: Number(row.lat), lng: Number(row.lng) },
    payload: row.payload,
    keys: keys.rows.filter((key) => key.observation_id === row.id).map((key) => ({ type: key.type, value: key.value })),
    observedAt: toDate(row.observed_at),
  }));
}

type LogRow = {
  id: string;
  action: MatchAction;
  method: MatchMethod;
  entity_id: string;
  other_entity_id: string | null;
  observation_id: string | null;
  score: number | null;
  reason: string | null;
  actor: string | null;
  created_at: unknown;
  undone_at: unknown;
};

function toLogEntry(row: LogRow): MatchLogEntry {
  return {
    id: row.id,
    action: row.action,
    method: row.method,
    entityId: row.entity_id,
    otherEntityId: row.other_entity_id,
    observationId: row.observation_id,
    score: row.score === null ? null : Number(row.score),
    reason: row.reason,
    actor: row.actor,
    createdAt: toDate(row.created_at),
    undoneAt: row.undone_at === null ? null : toDate(row.undone_at),
  };
}

/** The ledger rows that name the entity on either side, newest first. */
export async function listMatchLog(ctx: EntityResolutionContext, entityId: string, options: { readonly limit?: number } = {}): Promise<MatchLogEntry[]> {
  const rows = await ctx.db.execute<LogRow>(sql`
    select id, action, method, entity_id, other_entity_id, observation_id, score, reason, actor, created_at, undone_at
    from entity_resolution.match_log where entity_id = ${entityId} or other_entity_id = ${entityId}
    order by created_at desc, id desc limit ${clampLimit(options.limit)}
  `);
  return rows.rows.map(toLogEntry);
}

/** A merge or an attach with the names of both sides, for the admin page. */
export interface RecentMerge extends MatchLogEntry {
  readonly entityName: string | null;
  readonly otherEntityName: string | null;
}

/** The latest `merge` and `attach` rows, newest first, undone ones included (with `undoneAt`). */
export async function listRecentMerges(ctx: EntityResolutionContext, options: { readonly limit?: number } = {}): Promise<RecentMerge[]> {
  const rows = await ctx.db.execute<LogRow & { entity_name: string | null; other_entity_name: string | null }>(sql`
    select l.id, l.action, l.method, l.entity_id, l.other_entity_id, l.observation_id, l.score, l.reason, l.actor, l.created_at, l.undone_at,
      e.name as entity_name, coalesce(other.name, o.name) as other_entity_name
    from entity_resolution.match_log l
    join entity_resolution.entities e on e.id = l.entity_id
    left join entity_resolution.entities other on other.id = l.other_entity_id
    left join entity_resolution.observations o on o.id = l.observation_id
    where l.action in ('merge', 'attach')
    order by l.created_at desc, l.id desc limit ${clampLimit(options.limit)}
  `);
  return rows.rows.map((row) => ({ ...toLogEntry(row), entityName: row.entity_name, otherEntityName: row.other_entity_name }));
}

/** The open review items with both sides' cards, oldest first. */
export async function listReviewQueue(ctx: EntityResolutionContext, options: { readonly limit?: number } = {}): Promise<ReviewItem[]> {
  const rows = await ctx.db.execute<{ id: string; entity_a: string; entity_b: string; score: number; reason: string; created_at: unknown }>(sql`
    select id, entity_a, entity_b, score, reason, created_at from entity_resolution.review_items
    where status = 'open' order by created_at, id limit ${clampLimit(options.limit)}
  `);
  if (rows.rows.length === 0) return [];
  const config = getEntityResolutionOptions(ctx.config);
  const sides = await loadSides(ctx.db, [...new Set(rows.rows.flatMap((row) => [row.entity_a, row.entity_b]))], config, await loadPlatformKeys(ctx.db, config));
  const items: ReviewItem[] = [];
  for (const row of rows.rows) {
    const left = sides.get(row.entity_a);
    const right = sides.get(row.entity_b);
    // Merges move open items to the survivor, so both sides are active; an inconsistent row is skipped, not shown half.
    if (left === undefined || right === undefined) continue;
    items.push({ id: row.id, left: left.card, right: right.card, score: Number(row.score), reason: row.reason, createdAt: toDate(row.created_at) });
  }
  return items;
}

/**
 * Active entities with more than `suspicious.maxDistinctHardKeys` distinct values of one hard key type (platform keys
 * left out): likely several real things merged through a key nobody marked as a platform. Most values first.
 */
export async function findSuspiciousEntities(ctx: EntityResolutionContext, options: { readonly limit?: number } = {}): Promise<SuspiciousEntity[]> {
  const config = getEntityResolutionOptions(ctx.config);
  if (config.hardKeyTypes.length === 0) return [];
  const configured = config.platformKeys.map(getKeyId);
  const notConfigured = configured.length === 0 ? sql`` : sql`and (k.type || ':' || k.value) not in (${joinValues(configured)})`;
  const rows = await ctx.db.execute<{ entity_id: string; name: string | null; type: string; distinct_values: number; observations: number }>(sql`
    select o.entity_id, e.name, k.type, count(distinct k.value)::int as distinct_values,
      (select count(*)::int from entity_resolution.observations all_o where all_o.entity_id = o.entity_id) as observations
    from entity_resolution.observation_keys k
    join entity_resolution.observations o on o.id = k.observation_id
    join entity_resolution.entities e on e.id = o.entity_id and e.status = 'active'
    where k.type in (${joinValues(config.hardKeyTypes)})
      and not exists (select 1 from entity_resolution.platform_keys p where p.type = k.type and p.value = k.value)
      ${notConfigured}
    group by o.entity_id, e.name, k.type
    having count(distinct k.value) > ${config.suspicious.maxDistinctHardKeys}
    order by distinct_values desc, o.entity_id, k.type
    limit ${clampLimit(options.limit)}
  `);
  return rows.rows.map((row) => ({ entityId: row.entity_id, name: row.name, keyType: row.type, distinctValues: row.distinct_values, observations: row.observations }));
}
