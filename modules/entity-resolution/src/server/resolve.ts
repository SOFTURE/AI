// Matching: observations in (`ingestObservations`), entities against each other (`runDedupe`), an entity's
// observations again (`resplitEntity`). Hard keys and the rule score are decided inside a locked transaction; the
// judge is asked between transactions, and its verdict applied in a second one after checking both sides still stand.
import { errorLogLabel, err, ok, type Err, type Ok } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { sql } from "drizzle-orm";
import type { EntityJudge, IngestOutcome, IngestResult, JudgeVerdict, RunReport } from "../contract.js";
import { getNameTokens, normaliseAddress, normaliseKey, type EntityKey, type NormaliseOptions, type RawKey } from "../keys.js";
import type { EntityResolutionOptions } from "../options.js";
import { scoreProfiles, type GeoPoint } from "../score.js";
import { mergeEntities, queueReview, rejectPair } from "./merge.js";
import {
  buildSide,
  createEntity,
  findCandidates,
  getEntityResolutionOptions,
  getKeyId,
  hasOpenReview,
  isRejectedPair,
  joinValues,
  loadPlatformKeys,
  loadSides,
  lockResolution,
  orderBySeniority,
  resolveActiveEntity,
  toTimestamp,
  writeLog,
  type EntityResolutionContext,
  type MatchSide,
} from "./store.js";

/** One observation as a source gave it. */
export interface ObservationInput {
  /** Where it came from, e.g. `maps`, `website`, `booking`. */
  readonly source: string;
  /** Its id in that source; the same `source` and `externalId` update the stored observation. */
  readonly externalId: string;
  readonly payload: Readonly<Record<string, unknown>>;
  /** When the source showed it; the clock's now by default. */
  readonly observedAt?: Date;
}

/** What the app's extractor reads out of an observation. */
export interface ExtractedKeys {
  readonly name?: string | null;
  /** Typed keys before normalisation; values that do not normalise are dropped and reported. */
  readonly keys?: readonly RawKey[];
  readonly address?: string | null;
  readonly point?: GeoPoint | null;
}

export type KeyExtractor = (observation: ObservationInput) => ExtractedKeys;

export interface RunOptions {
  /** Decides pairs in the review band; without one they go to the review queue. */
  readonly judge?: EntityJudge;
  /** Who started the run, stored on the ledger rows of its decisions. */
  readonly actor?: string;
}

export interface IngestOptions extends RunOptions {
  readonly extractKeys: KeyExtractor;
}

const MAX_NAME_LENGTH = 500;
const MAX_SOURCE_LENGTH = 100;
const MAX_EXTERNAL_ID_LENGTH = 500;

interface Run {
  readonly ctx: EntityResolutionContext;
  readonly options: EntityResolutionOptions;
  readonly judge: EntityJudge | undefined;
  readonly actor: string | null;
  judgeCalls: number;
  merged: number;
  queuedForReview: number;
  rejected: number;
}

function startRun(ctx: EntityResolutionContext, runOptions: RunOptions): Run {
  return {
    ctx,
    options: getEntityResolutionOptions(ctx.config),
    judge: runOptions.judge,
    actor: runOptions.actor ?? null,
    judgeCalls: 0,
    merged: 0,
    queuedForReview: 0,
    rejected: 0,
  };
}

function toReport(run: Run): RunReport {
  return { merged: run.merged, queuedForReview: run.queuedForReview, rejected: run.rejected, judgeCalls: run.judgeCalls };
}

interface Normalised {
  readonly name: string | null;
  readonly address: string | null;
  readonly point: GeoPoint | null;
  readonly keys: EntityKey[];
  readonly tokens: string[];
  readonly dropped: RawKey[];
}

function normaliseExtracted(extracted: ExtractedKeys, options: NormaliseOptions): Normalised {
  const keys = new Map<string, EntityKey>();
  const dropped: RawKey[] = [];
  for (const raw of extracted.keys ?? []) {
    const key = normaliseKey(raw, options);
    if (key === null) dropped.push(raw);
    else keys.set(getKeyId(key), key);
  }
  const name = extracted.name?.trim().slice(0, MAX_NAME_LENGTH) || null;
  const address = extracted.address === undefined || extracted.address === null ? null : normaliseAddress(extracted.address)?.slice(0, MAX_NAME_LENGTH) ?? null;
  const point = extracted.point !== undefined && extracted.point !== null && isValidPoint(extracted.point) ? extracted.point : null;
  return { name, address, point, keys: [...keys.values()], tokens: name === null ? [] : getNameTokens(name), dropped };
}

function isValidPoint(point: GeoPoint): boolean {
  return Number.isFinite(point.lat) && Number.isFinite(point.lng) && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;
}

interface BandPair {
  readonly entityId: string;
  readonly otherEntityId: string;
  readonly score: number;
}

/**
 * Stores each observation and places it: with the entity it shares a hard key with (merging the others that share
 * one), with the best candidate at or above `thresholds.merge`, or in a new entity whose review-band candidates go to
 * the judge or the review queue. The same `source` and `externalId` update the stored observation and re-match its
 * entity. Returns one result per input in order, or `entity-resolution.invalid_observation` (nothing stored) when an
 * input has an empty or too long `source` or `externalId`.
 */
export async function ingestObservations(
  ctx: EntityResolutionContext,
  inputs: readonly ObservationInput[],
  options: IngestOptions,
): Promise<Ok<{ readonly results: readonly IngestResult[]; readonly report: RunReport }> | Err<"entity-resolution.invalid_observation">> {
  if (inputs.some((input) => !isValidIdentity(input))) return err("entity-resolution.invalid_observation");
  const run = startRun(ctx, options);
  const results: IngestResult[] = [];
  for (const input of inputs) {
    const normalised = normaliseExtracted(options.extractKeys(input), { defaultCountry: run.options.defaultCountry });
    const placed = await ctx.db.transaction(async (tx: Queryable) => {
      await lockResolution(tx);
      return placeObservation(run, tx, input, normalised);
    });
    results.push({ observationId: placed.observationId, outcome: placed.outcome, droppedKeys: normalised.dropped });
    if (placed.outcome.kind === "updated") await matchEntity(run, placed.outcome.entityId);
    else await decideBand(run, placed.band);
  }
  return ok({ results, report: toReport(run) });
}

function isValidIdentity(input: ObservationInput): boolean {
  return (
    input.source.trim() !== "" && input.source.length <= MAX_SOURCE_LENGTH && input.externalId.trim() !== "" && input.externalId.length <= MAX_EXTERNAL_ID_LENGTH
  );
}

interface Placement {
  readonly observationId: string;
  readonly outcome: IngestOutcome;
  readonly band: readonly BandPair[];
}

async function placeObservation(run: Run, tx: Queryable, input: ObservationInput, normalised: Normalised): Promise<Placement> {
  const { ctx, options } = run;
  const existing = await tx.execute<{ id: string; entity_id: string }>(sql`
    select id, entity_id from entity_resolution.observations where source = ${input.source} and external_id = ${input.externalId}
  `);
  const found = existing.rows[0];
  if (found !== undefined) {
    await writeObservation(run, tx, { id: found.id, entityId: found.entity_id, input, normalised });
    return { observationId: found.id, outcome: { kind: "updated", entityId: found.entity_id }, band: [] };
  }

  const platformKeys = await loadPlatformKeys(tx, options);
  const candidates = await findCandidates(tx, { keys: normalised.keys, tokens: normalised.tokens, excludeEntityId: null }, options, platformKeys);
  const hardHits = candidates.filter((candidate) => candidate.sharesHardKey).map((candidate) => candidate.entityId);
  if (hardHits.length > 0) {
    const sides = await loadSides(tx, hardHits, options, platformKeys);
    const ordered = await orderEntities(tx, hardHits);
    // Candidates come from active entities, the oldest first.
    const targetId = ordered[0]!;
    const self = buildSide({ entityId: "", names: [], addresses: [], points: [], keys: normalised.keys, sources: [] }, options, platformKeys);
    const shared = [...self.hardKeys].filter((key) => sides.get(targetId)?.hardKeys.has(key));
    const observationId = await writeObservation(run, tx, { id: null, entityId: targetId, input, normalised });
    const logId = await writeLog(ctx, tx, { action: "attach", method: "hard_key", entityId: targetId, observationId, reason: `shared key ${shared.join(", ")}`, actor: run.actor });
    for (const otherId of ordered.slice(1)) {
      if (await isRejectedPair(tx, targetId, otherId)) continue;
      const otherShared = [...self.hardKeys].filter((key) => sides.get(otherId)?.hardKeys.has(key));
      await mergeEntities(ctx, tx, { survivorId: targetId, absorbedId: otherId, method: "hard_key", reason: `shared key ${otherShared.join(", ")}`, actor: run.actor });
      run.merged += 1;
    }
    return { observationId, outcome: { kind: "attached", entityId: targetId, method: "hard_key", score: null, logId }, band: [] };
  }

  const sides = await loadSides(tx, candidates.map((candidate) => candidate.entityId), options, platformKeys);
  const self = buildSide(
    {
      entityId: "",
      names: normalised.name === null ? [] : [normalised.name],
      addresses: normalised.address === null ? [] : [normalised.address],
      points: normalised.point === null ? [] : [normalised.point],
      keys: normalised.keys,
      sources: [input.source],
    },
    options,
    platformKeys,
  );
  const scored = scoreAgainst(run, self, [...sides.values()]);
  const best = scored[0];
  if (best !== undefined && best.score >= options.thresholds.merge) {
    const observationId = await writeObservation(run, tx, { id: null, entityId: best.entityId, input, normalised });
    const logId = await writeLog(ctx, tx, { action: "attach", method: "rule", entityId: best.entityId, observationId, score: best.score, reason: best.reason, actor: run.actor });
    return { observationId, outcome: { kind: "attached", entityId: best.entityId, method: "rule", score: best.score, logId }, band: [] };
  }
  const entityId = await createEntity(ctx, tx, normalised.name);
  const observationId = await writeObservation(run, tx, { id: null, entityId, input, normalised });
  const band = scored.filter((pair) => pair.score >= options.thresholds.review).map((pair) => ({ entityId, otherEntityId: pair.entityId, score: pair.score }));
  return { observationId, outcome: { kind: "created", entityId }, band };
}

async function orderEntities(tx: Queryable, entityIds: readonly string[]): Promise<string[]> {
  const result = await tx.execute<{ id: string }>(sql`select id from entity_resolution.entities where id in (${joinValues(entityIds)}) order by seq`);
  return result.rows.map((row) => row.id);
}

interface Scored {
  readonly entityId: string;
  readonly score: number;
  readonly reason: string;
}

function scoreAgainst(run: Run, self: MatchSide, others: readonly MatchSide[]): Scored[] {
  const { weights, geo } = run.options;
  return others
    .map((other) => {
      const match = scoreProfiles(self.profile, other.profile, weights, geo);
      const parts = [
        match.name === null ? null : `name ${match.name.toFixed(2)}`,
        match.address === null ? null : `address ${match.address.toFixed(2)}`,
        match.distanceMeters === null ? null : `${String(Math.round(match.distanceMeters))} m apart`,
        match.softKeys === null ? null : match.softKeys === 1 ? "shared soft key" : "no shared soft key",
      ].filter((part) => part !== null);
      return { entityId: other.card.entityId, score: match.score, reason: `rule score ${match.score.toFixed(2)}: ${parts.join(", ")}` };
    })
    .sort((a, b) => b.score - a.score || a.entityId.localeCompare(b.entityId));
}

interface ObservationWrite {
  readonly id: string | null;
  readonly entityId: string;
  readonly input: ObservationInput;
  readonly normalised: Normalised;
}

async function writeObservation(run: Run, tx: Queryable, write: ObservationWrite): Promise<string> {
  const { input, normalised } = write;
  const now = run.ctx.clock.now();
  const observedAt = toTimestamp(input.observedAt ?? now);
  const lat = normalised.point?.lat ?? null;
  const lng = normalised.point?.lng ?? null;
  let id = write.id;
  if (id === null) {
    const inserted = await tx.execute<{ id: string }>(sql`
      insert into entity_resolution.observations (source, external_id, entity_id, name, address, lat, lng, payload, observed_at, created_at, updated_at)
      values (${input.source}, ${input.externalId}, ${write.entityId}, ${normalised.name}, ${normalised.address}, ${lat}, ${lng},
        ${JSON.stringify(input.payload)}::jsonb, ${observedAt}, ${toTimestamp(now)}, ${toTimestamp(now)})
      returning id
    `);
    // An insert with returning yields its row.
    id = inserted.rows[0]!.id;
  } else {
    await tx.execute(sql`
      update entity_resolution.observations set name = ${normalised.name}, address = ${normalised.address}, lat = ${lat}, lng = ${lng},
        payload = ${JSON.stringify(input.payload)}::jsonb, observed_at = ${observedAt}, updated_at = ${toTimestamp(now)}
      where id = ${id}
    `);
    await tx.execute(sql`delete from entity_resolution.observation_keys where observation_id = ${id}`);
    await tx.execute(sql`delete from entity_resolution.observation_tokens where observation_id = ${id}`);
  }
  for (const key of normalised.keys) {
    await tx.execute(sql`insert into entity_resolution.observation_keys (observation_id, type, value) values (${id}, ${key.type}, ${key.value})`);
  }
  for (const token of normalised.tokens.filter((value) => value.length <= 100)) {
    await tx.execute(sql`insert into entity_resolution.observation_tokens (observation_id, token) values (${id}, ${token})`);
  }
  await tx.execute(sql`update entity_resolution.entities set name = ${normalised.name} where id = ${write.entityId} and name is null`);
  return id;
}

/**
 * Matches one active entity against the others: merges those sharing a hard key and those at or above
 * `thresholds.merge` (the older entity survives), and hands the review band to the judge or the queue. Pairs already
 * rejected or open in the queue are skipped.
 */
async function matchEntity(run: Run, entityId: string): Promise<void> {
  const { ctx, options } = run;
  const band = await ctx.db.transaction(async (tx: Queryable): Promise<BandPair[]> => {
    await lockResolution(tx);
    let currentId = await resolveActiveEntity(tx, entityId);
    if (currentId === null) return [];
    const platformKeys = await loadPlatformKeys(tx, options);
    const self = (await loadSides(tx, [currentId], options, platformKeys)).get(currentId);
    if (self === undefined) return [];
    const tokens = [...new Set(self.card.names.flatMap(getNameTokens))];
    const candidates = await findCandidates(tx, { keys: self.card.keys, tokens, excludeEntityId: currentId }, options, platformKeys);
    const sides = await loadSides(tx, candidates.map((candidate) => candidate.entityId), options, platformKeys);
    const pending: BandPair[] = [];
    const merge = async (otherId: string, method: "hard_key" | "rule", score: number | null, reason: string) => {
      const [survivorId, absorbedId] = await orderBySeniority(tx, currentId!, otherId);
      await mergeEntities(ctx, tx, { survivorId, absorbedId, method, score, reason, actor: run.actor });
      run.merged += 1;
      currentId = survivorId;
    };
    for (const candidate of candidates) {
      const other = sides.get(candidate.entityId);
      if (other === undefined || (await isRejectedPair(tx, currentId, candidate.entityId))) continue;
      const shared = [...self.hardKeys].filter((key) => other.hardKeys.has(key));
      if (shared.length > 0) {
        await merge(candidate.entityId, "hard_key", null, `shared key ${shared.join(", ")}`);
        continue;
      }
      const [scored] = scoreAgainst(run, self, [other]);
      if (scored === undefined || scored.score < options.thresholds.review) continue;
      if (scored.score >= options.thresholds.merge) await merge(candidate.entityId, "rule", scored.score, scored.reason);
      else pending.push({ entityId: currentId, otherEntityId: candidate.entityId, score: scored.score });
    }
    // The pairs in the band keep their scores; decideBand resolves both sides again before it acts.
    return pending;
  });
  await decideBand(run, band);
}

/**
 * The review band: each pair goes to the judge while the run has judge calls left, else to the review queue. The
 * judge's yes merges, no rejects, unsure (or a failure) queues. Both sides are resolved again before the verdict is
 * applied, since other work may have merged them meanwhile.
 */
async function decideBand(run: Run, pairs: readonly BandPair[]): Promise<void> {
  const { ctx, options } = run;
  for (const pair of [...pairs].sort((a, b) => b.score - a.score)) {
    const sides = await ctx.db.transaction(async (tx: Queryable) => {
      const left = await resolveActiveEntity(tx, pair.entityId);
      const right = await resolveActiveEntity(tx, pair.otherEntityId);
      if (left === null || right === null || left === right) return null;
      if ((await isRejectedPair(tx, left, right)) || (await hasOpenReview(tx, left, right))) return null;
      const platformKeys = await loadPlatformKeys(tx, options);
      const loaded = await loadSides(tx, [left, right], options, platformKeys);
      const leftSide = loaded.get(left);
      const rightSide = loaded.get(right);
      return leftSide === undefined || rightSide === undefined ? null : { left: leftSide, right: rightSide };
    });
    if (sides === null) continue;

    let verdict: JudgeVerdict;
    if (run.judge === undefined) verdict = { verdict: "unsure", reason: "no_judge" };
    else if (run.judgeCalls >= options.judge.maxCallsPerRun) verdict = { verdict: "unsure", reason: "judge_limit" };
    else {
      run.judgeCalls += 1;
      verdict = await askJudge(run.judge, { left: sides.left.card, right: sides.right.card, score: pair.score });
    }

    await ctx.db.transaction(async (tx: Queryable) => {
      await lockResolution(tx);
      const left = await resolveActiveEntity(tx, sides.left.card.entityId);
      const right = await resolveActiveEntity(tx, sides.right.card.entityId);
      if (left === null || right === null || left === right) return;
      if (await isRejectedPair(tx, left, right)) return;
      if (verdict.verdict === "yes") {
        const [survivorId, absorbedId] = await orderBySeniority(tx, left, right);
        await mergeEntities(ctx, tx, { survivorId, absorbedId, method: "ai", score: pair.score, reason: verdict.reason, actor: run.actor });
        run.merged += 1;
      } else if (verdict.verdict === "no") {
        await rejectPair(ctx, tx, { entityId: left, otherEntityId: right, method: "ai", score: pair.score, reason: verdict.reason, actor: run.actor });
        run.rejected += 1;
      } else if (await queueReview(ctx, tx, { entityId: left, otherEntityId: right, score: pair.score, reason: verdict.reason })) {
        run.queuedForReview += 1;
      }
    });
  }
}

async function askJudge(judge: EntityJudge, request: Parameters<EntityJudge>[0]): Promise<JudgeVerdict> {
  try {
    const verdict = await judge(request);
    if (verdict.verdict !== "yes" && verdict.verdict !== "no" && verdict.verdict !== "unsure") return { verdict: "unsure", reason: "judge_failed" };
    return { verdict: verdict.verdict, reason: verdict.reason.trim() || verdict.verdict };
  } catch (error) {
    console.error(`@softure-ai/entity-resolution: the judge failed: ${errorLogLabel(error)}`);
    return { verdict: "unsure", reason: "judge_failed" };
  }
}

/**
 * A dedupe pass over the active entities, oldest first: each is matched against the others as `matchEntity` does
 * for an updated observation. `limit` caps how many entities the pass starts from (default all).
 */
export async function runDedupe(ctx: EntityResolutionContext, options: RunOptions & { readonly limit?: number } = {}): Promise<RunReport> {
  const run = startRun(ctx, options);
  const limit = options.limit === undefined ? sql`` : sql`limit ${Math.max(0, Math.floor(options.limit))}`;
  const result = await ctx.db.execute<{ id: string }>(sql`select id from entity_resolution.entities where status = 'active' order by seq ${limit}`);
  for (const row of result.rows) await matchEntity(run, row.id);
  return toReport(run);
}

/**
 * Splits an active entity into one entity per observation (the first observation keeps the entity), writing a
 * `split` row for each, then matches every part again: shared hard keys and the rule score put back together what
 * still belongs together, so a resplit after marking a platform key undoes the merges that key caused.
 */
export async function resplitEntity(ctx: EntityResolutionContext, entityId: string, options: RunOptions = {}): Promise<Ok<RunReport> | Err<"entity-resolution.not_found">> {
  const run = startRun(ctx, options);
  const parts = await ctx.db.transaction(async (tx: Queryable): Promise<string[] | null> => {
    await lockResolution(tx);
    const entity = await tx.execute(sql`select 1 from entity_resolution.entities where id = ${entityId} and status = 'active'`);
    if (entity.rows.length === 0) return null;
    const observations = await tx.execute<{ id: string; name: string | null }>(sql`
      select id, name from entity_resolution.observations where entity_id = ${entityId} order by seq
    `);
    const created: string[] = [];
    for (const observation of observations.rows.slice(1)) {
      const partId = await createEntity(ctx, tx, observation.name);
      await tx.execute(sql`update entity_resolution.observations set entity_id = ${partId}, updated_at = ${toTimestamp(ctx.clock.now())} where id = ${observation.id}`);
      await writeLog(ctx, tx, { action: "split", method: "split", entityId, otherEntityId: partId, observationId: observation.id, actor: run.actor });
      created.push(partId);
    }
    return created;
  });
  if (parts === null) return err("entity-resolution.not_found");
  for (const partId of [entityId, ...parts]) await matchEntity(run, partId);
  return ok(toReport(run));
}
