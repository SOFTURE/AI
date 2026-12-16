// Drizzle view of the module's tables (migration 0001). The migration is the source of truth; this file only types
// the queries.
import { integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const crawlerSchema = pgSchema("crawler");

export const sources = crawlerSchema.table("sources", {
  name: text("name").primaryKey(),
  consecutiveBlocks: integer("consecutive_blocks").notNull().default(0),
  lastBlockReason: text("last_block_reason"),
  lastBlockAt: timestamp("last_block_at", { withTimezone: true }),
  pausedUntil: timestamp("paused_until", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export type SourceRow = typeof sources.$inferSelect;

export const tasks = crawlerSchema.table("tasks", {
  id: uuid("id").primaryKey(),
  source: text("source").notNull(),
  url: text("url").notNull(),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull(),
  status: text("status", { enum: ["pending", "done", "unavailable", "failed"] }).notNull(),
  failures: integer("failures").notNull().default(0),
  transientFailures: integer("transient_failures").notNull().default(0),
  lastError: text("last_error"),
  httpStatus: integer("http_status"),
  finalUrl: text("final_url"),
  contentSha256: text("content_sha256"),
  snapshotFileId: uuid("snapshot_file_id"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
  result: jsonb("result"),
  parseError: text("parse_error"),
  parsedAt: timestamp("parsed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export type TaskRow = typeof tasks.$inferSelect;
