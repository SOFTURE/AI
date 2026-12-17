// Drizzle view of the module's tables (migrations/0001_create_entity_resolution.sql). The migration is the source of
// truth; this file only types the queries an app may run against them.
import { bigint, doublePrecision, jsonb, pgSchema, primaryKey, real, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const entityResolutionSchema = pgSchema("entity_resolution");

export const entities = entityResolutionSchema.table("entities", {
  id: uuid("id").primaryKey().defaultRandom(),
  seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
  name: text("name"),
  status: text("status").$type<"active" | "merged">().notNull(),
  mergedInto: uuid("merged_into"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const observations = entityResolutionSchema.table("observations", {
  id: uuid("id").primaryKey().defaultRandom(),
  seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
  source: text("source").notNull(),
  externalId: text("external_id").notNull(),
  entityId: uuid("entity_id").notNull(),
  name: text("name"),
  address: text("address"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const observationKeys = entityResolutionSchema.table(
  "observation_keys",
  { observationId: uuid("observation_id").notNull(), type: text("type").notNull(), value: text("value").notNull() },
  (table) => [primaryKey({ columns: [table.observationId, table.type, table.value] })],
);

export const observationTokens = entityResolutionSchema.table(
  "observation_tokens",
  { observationId: uuid("observation_id").notNull(), token: text("token").notNull() },
  (table) => [primaryKey({ columns: [table.observationId, table.token] })],
);

export const matchLog = entityResolutionSchema.table("match_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  action: text("action").notNull(),
  method: text("method").notNull(),
  entityId: uuid("entity_id").notNull(),
  otherEntityId: uuid("other_entity_id"),
  observationId: uuid("observation_id"),
  score: real("score"),
  reason: text("reason"),
  details: jsonb("details").$type<Record<string, unknown>>().notNull(),
  actor: text("actor"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
  undoneBy: uuid("undone_by"),
});

export const rejectedPairs = entityResolutionSchema.table(
  "rejected_pairs",
  {
    entityA: uuid("entity_a").notNull(),
    entityB: uuid("entity_b").notNull(),
    method: text("method").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.entityA, table.entityB] })],
);

export const reviewItems = entityResolutionSchema.table("review_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  entityA: uuid("entity_a").notNull(),
  entityB: uuid("entity_b").notNull(),
  score: real("score").notNull(),
  reason: text("reason").notNull(),
  status: text("status").$type<"open" | "accepted" | "rejected" | "stale">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decidedBy: text("decided_by"),
});

export const platformKeys = entityResolutionSchema.table(
  "platform_keys",
  { type: text("type").notNull(), value: text("value").notNull(), note: text("note"), createdAt: timestamp("created_at", { withTimezone: true }).notNull() },
  (table) => [primaryKey({ columns: [table.type, table.value] })],
);
