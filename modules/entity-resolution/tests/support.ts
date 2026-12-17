// Shared setup: an app configuration with the module, a migrated PGlite database, and a key extractor for test
// listings whose payload holds the fields by name.
import { createTestClock, defineSoftureConfig, type SoftureConfig, type TestClock } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { entityResolution, type EntityResolutionOptionsInput, type RawKey } from "@softure-ai/entity-resolution";
import type { EntityResolutionContext, ExtractedKeys, ObservationInput } from "@softure-ai/entity-resolution/server";

export const NOW = new Date("2026-12-16T12:00:00Z");

export const OPTIONS: EntityResolutionOptionsInput = {
  platformKeys: [{ type: "domain", value: "booksy.com" }],
};

export function createConfig(options: EntityResolutionOptionsInput = OPTIONS): SoftureConfig {
  return defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "Europe/Warsaw",
    appOrigin: "http://localhost:3000",
    modules: [entityResolution(options)],
  });
}

export interface TestResolution {
  readonly ctx: EntityResolutionContext;
  readonly clock: TestClock;
  readonly database: TestDatabase;
}

export async function createTestResolution(config: SoftureConfig = createConfig()): Promise<TestResolution> {
  const database = await createTestDatabase(config.modules);
  const clock = createTestClock(NOW);
  return { ctx: { db: database.db, clock, config }, clock, database };
}

/** A test listing: the fields an extractor reads. */
export interface Listing {
  readonly name?: string;
  readonly phone?: string;
  readonly domain?: string;
  readonly email?: string;
  readonly instagram?: string;
  readonly taxId?: string;
  readonly address?: string;
  readonly lat?: number;
  readonly lng?: number;
}

export function listing(source: string, externalId: string, fields: Listing): ObservationInput {
  return { source, externalId, payload: { ...fields } };
}

export function extractKeys(observation: ObservationInput): ExtractedKeys {
  const fields = observation.payload as Listing;
  const keys: RawKey[] = [];
  if (fields.phone !== undefined) keys.push({ type: "phone", value: fields.phone });
  if (fields.domain !== undefined) keys.push({ type: "domain", value: fields.domain });
  if (fields.email !== undefined) keys.push({ type: "email", value: fields.email });
  if (fields.instagram !== undefined) keys.push({ type: "social", value: fields.instagram });
  if (fields.taxId !== undefined) keys.push({ type: "tax_id", value: fields.taxId });
  return {
    name: fields.name ?? null,
    keys,
    address: fields.address ?? null,
    point: fields.lat === undefined || fields.lng === undefined ? null : { lat: fields.lat, lng: fields.lng },
  };
}

/** Active entities as sorted lists of their observations' `source/externalId`, sorted. */
export async function listGroups(database: TestDatabase): Promise<string[][]> {
  const result = await database.client.query<{ entity_id: string; ref: string }>(`
    select o.entity_id, o.source || '/' || o.external_id as ref
    from entity_resolution.observations o join entity_resolution.entities e on e.id = o.entity_id and e.status = 'active'
    order by ref
  `);
  const groups = new Map<string, string[]>();
  for (const row of result.rows) groups.set(row.entity_id, [...(groups.get(row.entity_id) ?? []), row.ref]);
  return [...groups.values()].sort((a, b) => (a[0] ?? "").localeCompare(b[0] ?? ""));
}

/** The ledger as `action method`, sorted (rows of one test share the clock instant). */
export async function listLog(database: TestDatabase): Promise<string[]> {
  const result = await database.client.query<{ action: string; method: string }>(`select action, method from entity_resolution.match_log `);
  return result.rows.map((row) => `${row.action} ${row.method}`).sort();
}

// Piotrkowska 12, Lodz, and points around it.
export const HERE = { lat: 51.76, lng: 19.457 };
/** About 100 m north. */
export const NEAR = { lat: 51.7609, lng: 19.457 };
/** About 5.5 km north. */
export const FAR = { lat: 51.81, lng: 19.457 };
