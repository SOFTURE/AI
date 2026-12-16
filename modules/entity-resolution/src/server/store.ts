// The SQL the server functions share: the module context, the write lock, entity cards, candidate search, pairs and
// the ledger. Every function here runs on the handle it is given (the app's database or a transaction).
import { getModule, type ModuleContext, type SoftureConfig } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { sql, type SQL } from "drizzle-orm";
import type { EntityCard, MatchAction, MatchMethod } from "../contract.js";
import type { EntityKey } from "../keys.js";
import type { EntityResolutionOptions } from "../options.js";
import type { GeoPoint, MatchProfile } from "../score.js";

export type EntityResolutionContext = ModuleContext<Queryable>;

const MODULE_ID = "entity-resolution";

/** The parsed options. Throws when the app did not enable the module: calling its functions then is a bug. */
export function getEntityResolutionOptions(config: SoftureConfig): EntityResolutionOptions {
  const module = getModule(config, MODULE_ID);
  if (module === undefined) {
    throw new Error("@softure-ai/entity-resolution: the module is not enabled; add entityResolution({ ... }) to modules in softure.config.ts");
  }
  // The module factory parsed these options with entityResolutionOptionsSchema.
  return module.options as EntityResolutionOptions;
}

/** Serialises every write of the module: matching reads candidates and then writes, which must not interleave. */
export async function lockResolution(tx: Queryable): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('entity-resolution', 0))`);
}

export function joinValues(values: readonly string[]): SQL {
  return sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );
}

function joinKeys(keys: readonly EntityKey[]): SQL {
  return sql.join(
    keys.map((key) => sql`(${key.type}, ${key.value})`),
    sql`, `,
  );
}

export function toDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

export function toTimestamp(date: Date): SQL {
  return sql`${date.toISOString()}::timestamptz`;
}

/** The two ids smaller first, as pairs are stored. */
export function orderPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export function getKeyId(key: EntityKey): string {
  return `${key.type}:${key.value}`;
}

/** The configured platform keys and the ones marked at runtime, as `type:value`. */
export async function loadPlatformKeys(db: Queryable, options: EntityResolutionOptions): Promise<Set<string>> {
  const result = await db.execute<{ type: string; value: string }>(sql`select type, value from entity_resolution.platform_keys`);
  return new Set([...options.platformKeys.map(getKeyId), ...result.rows.map((row) => getKeyId(row))]);
}

/** What one side of a match is made of. */
export interface MatchSide {
  readonly card: EntityCard;
  readonly profile: MatchProfile;
  /** Hard, non-platform keys as `type:value`. */
  readonly hardKeys: ReadonlySet<string>;
}

export interface SideInput {
  readonly entityId: string;
  readonly names: readonly string[];
  readonly addresses: readonly string[];
  readonly points: readonly GeoPoint[];
  readonly keys: readonly EntityKey[];
  readonly sources: readonly string[];
}

/** Splits keys into hard, soft and platform ones and builds the card and the score profile. */
export function buildSide(input: SideInput, options: EntityResolutionOptions, platformKeys: ReadonlySet<string>): MatchSide {
  const hardTypes = new Set(options.hardKeyTypes);
  const hardKeys = new Set<string>();
  const softKeys: string[] = [];
  for (const key of input.keys) {
    const id = getKeyId(key);
    if (platformKeys.has(id)) continue;
    if (hardTypes.has(key.type)) hardKeys.add(id);
    else softKeys.push(id);
  }
  const card: EntityCard = { entityId: input.entityId, names: input.names, addresses: input.addresses, keys: input.keys, sources: input.sources, points: input.points };
  return { card, profile: { names: input.names, addresses: input.addresses, points: input.points, softKeys }, hardKeys };
}

type ObservationRow = {
  readonly id: string;
  readonly entity_id: string;
  readonly source: string;
  readonly name: string | null;
  readonly address: string | null;
  readonly lat: number | null;
  readonly lng: number | null;
};

/** The match sides of active entities, by id; an id that is not an active entity is left out. */
export async function loadSides(db: Queryable, entityIds: readonly string[], options: EntityResolutionOptions, platformKeys: ReadonlySet<string>): Promise<Map<string, MatchSide>> {
  const sides = new Map<string, MatchSide>();
  if (entityIds.length === 0) return sides;
  const observations = await db.execute<ObservationRow>(sql`
    select o.id, o.entity_id, o.source, o.name, o.address, o.lat, o.lng
    from entity_resolution.observations o
    join entity_resolution.entities e on e.id = o.entity_id and e.status = 'active'
    where o.entity_id in (${joinValues(entityIds)})
    order by o.seq
  `);
  const keys = await db.execute<{ entity_id: string; type: string; value: string }>(sql`
    select distinct o.entity_id, k.type, k.value
    from entity_resolution.observation_keys k
    join entity_resolution.observations o on o.id = k.observation_id
    where o.entity_id in (${joinValues(entityIds)})
    order by k.type, k.value
  `);
  const inputs = new Map<string, { names: string[]; addresses: string[]; points: GeoPoint[]; keys: EntityKey[]; sources: string[] }>();
  for (const row of observations.rows) {
    let input = inputs.get(row.entity_id);
    if (input === undefined) {
      input = { names: [], addresses: [], points: [], keys: [], sources: [] };
      inputs.set(row.entity_id, input);
    }
    if (row.name !== null && !input.names.includes(row.name)) input.names.push(row.name);
    if (row.address !== null && !input.addresses.includes(row.address)) input.addresses.push(row.address);
    if (row.lat !== null && row.lng !== null) input.points.push({ lat: Number(row.lat), lng: Number(row.lng) });
    if (!input.sources.includes(row.source)) input.sources.push(row.source);
  }
  for (const row of keys.rows) inputs.get(row.entity_id)?.keys.push({ type: row.type, value: row.value });
  for (const [entityId, input] of inputs) sides.set(entityId, buildSide({ entityId, ...input }, options, platformKeys));
  return sides;
}

export interface Candidate {
  readonly entityId: string;
  /** Shares a hard, non-platform key. */
  readonly sharesHardKey: boolean;
}

/**
 * Active entities sharing a non-platform key or a name token with the given ones, those sharing a hard key first,
 * then by the count of shared keys and tokens; at most `maxCandidates`.
 */
export async function findCandidates(
  db: Queryable,
  input: { readonly keys: readonly EntityKey[]; readonly tokens: readonly string[]; readonly excludeEntityId: string | null },
  options: EntityResolutionOptions,
  platformKeys: ReadonlySet<string>,
): Promise<Candidate[]> {
  const keys = input.keys.filter((key) => !platformKeys.has(getKeyId(key)));
  if (keys.length === 0 && input.tokens.length === 0) return [];
  const hardTypes = options.hardKeyTypes.length === 0 ? sql`false` : sql`k.type in (${joinValues(options.hardKeyTypes)})`;
  const parts: SQL[] = [];
  if (keys.length > 0) {
    parts.push(sql`
      select o.entity_id, count(*)::int as shared, bool_or(${hardTypes}) as hard
      from entity_resolution.observation_keys k
      join entity_resolution.observations o on o.id = k.observation_id
      where (k.type, k.value) in (${joinKeys(keys)})
      group by o.entity_id
    `);
  }
  if (input.tokens.length > 0) {
    parts.push(sql`
      select o.entity_id, count(*)::int as shared, false as hard
      from entity_resolution.observation_tokens t
      join entity_resolution.observations o on o.id = t.observation_id
      where t.token in (${joinValues(input.tokens)})
      group by o.entity_id
    `);
  }
  const exclude = input.excludeEntityId === null ? sql`` : sql`where entity_id <> ${input.excludeEntityId}`;
  const result = await db.execute<{ entity_id: string; hard: boolean }>(sql`
    select entity_id, bool_or(hard) as hard
    from (${sql.join(parts, sql` union all `)}) hits
    ${exclude}
    group by entity_id
    order by bool_or(hard) desc, sum(shared) desc, entity_id
    limit ${options.maxCandidates}
  `);
  return result.rows.map((row) => ({ entityId: row.entity_id, sharesHardKey: row.hard }));
}

/** The active entity an id ends up in after merges; `null` for an unknown id. */
export async function resolveActiveEntity(db: Queryable, entityId: string): Promise<string | null> {
  const result = await db.execute<{ id: string }>(sql`
    with recursive chain as (
      select id, merged_into, status, 0 as depth from entity_resolution.entities where id = ${entityId}
      union all
      select e.id, e.merged_into, e.status, chain.depth + 1
      from entity_resolution.entities e join chain on e.id = chain.merged_into
      where chain.depth < 1000
    )
    select id from chain where status = 'active' limit 1
  `);
  return result.rows[0]?.id ?? null;
}

export async function isRejectedPair(db: Queryable, a: string, b: string): Promise<boolean> {
  const [first, second] = orderPair(a, b);
  const result = await db.execute(sql`select 1 from entity_resolution.rejected_pairs where entity_a = ${first} and entity_b = ${second}`);
  return result.rows.length > 0;
}

export async function hasOpenReview(db: Queryable, a: string, b: string): Promise<boolean> {
  const [first, second] = orderPair(a, b);
  const result = await db.execute(sql`select 1 from entity_resolution.review_items where entity_a = ${first} and entity_b = ${second} and status = 'open'`);
  return result.rows.length > 0;
}

/** The two entities as `[survivor, absorbed]`: the older one survives a merge, so the ids an app holds stay valid longest. */
export async function orderBySeniority(db: Queryable, a: string, b: string): Promise<[string, string]> {
  const result = await db.execute<{ id: string }>(sql`select id from entity_resolution.entities where id in (${a}, ${b}) order by seq`);
  return result.rows[0]?.id === b ? [b, a] : [a, b];
}

export interface LogInput {
  readonly action: MatchAction;
  readonly method: MatchMethod;
  readonly entityId: string;
  readonly otherEntityId?: string | null;
  readonly observationId?: string | null;
  readonly score?: number | null;
  readonly reason?: string | null;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly actor?: string | null;
}

const MAX_REASON_LENGTH = 2000;

export async function writeLog(ctx: EntityResolutionContext, db: Queryable, input: LogInput): Promise<string> {
  const reason = input.reason === undefined || input.reason === null ? null : input.reason.slice(0, MAX_REASON_LENGTH);
  const result = await db.execute<{ id: string }>(sql`
    insert into entity_resolution.match_log (action, method, entity_id, other_entity_id, observation_id, score, reason, details, actor, created_at)
    values (${input.action}, ${input.method}, ${input.entityId}, ${input.otherEntityId ?? null}, ${input.observationId ?? null}, ${input.score ?? null},
      ${reason}, ${JSON.stringify(input.details ?? {})}::jsonb, ${input.actor ?? null}, ${toTimestamp(ctx.clock.now())})
    returning id
  `);
  // An insert with returning yields its row.
  return result.rows[0]!.id;
}

export async function createEntity(ctx: EntityResolutionContext, db: Queryable, name: string | null): Promise<string> {
  const now = toTimestamp(ctx.clock.now());
  const result = await db.execute<{ id: string }>(sql`
    insert into entity_resolution.entities (name, status, created_at, updated_at) values (${name}, 'active', ${now}, ${now}) returning id
  `);
  // An insert with returning yields its row.
  return result.rows[0]!.id;
}
