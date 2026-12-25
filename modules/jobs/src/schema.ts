// Drizzle view of the module's tables (migrations/). The migrations are the source of truth; this
// file only types the queries.
import { bigint, customType, date, integer, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const jobsSchema = pgSchema("jobs");

export const jobs = jobsSchema.table("jobs", {
  id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
  queue: text("queue").notNull(),
  payload: jsonb("payload").notNull(),
  status: text("status", { enum: ["pending", "running", "succeeded", "failed", "cancelled"] }).notNull(),
  attempts: integer("attempts").notNull(),
  maxAttempts: integer("max_attempts").notNull(),
  runAt: timestamp("run_at", { withTimezone: true }).notNull(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lockedBy: text("locked_by"),
  claimToken: uuid("claim_token"),
  dedupKey: text("dedup_key"),
  origin: text("origin").notNull().default("app"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  progress: jsonb("progress"),
  progressAt: timestamp("progress_at", { withTimezone: true }),
  cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
  ownerId: text("owner_id"),
  resultRef: text("result_ref"),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  rateKey: text("rate_key").notNull().default(""),
});

export type JobRow = typeof jobs.$inferSelect;

export const runs = jobsSchema.table("runs", {
  id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
  jobId: bigint("job_id", { mode: "bigint" }).notNull(),
  queue: text("queue").notNull(),
  origin: text("origin").notNull(),
  attempt: integer("attempt").notNull(),
  outcome: text("outcome", { enum: ["succeeded", "retried", "failed", "cancelled"] }).notNull(),
  errorCode: text("error_code"),
  summary: jsonb("summary"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull(),
});

export type RunRow = typeof runs.$inferSelect;

export const schedules = jobsSchema.table("schedules", {
  name: text("name").primaryKey(),
  lastSlotAt: timestamp("last_slot_at", { withTimezone: true }).notNull(),
  lastSucceededAt: timestamp("last_succeeded_at", { withTimezone: true }),
  lastFailedAt: timestamp("last_failed_at", { withTimezone: true }),
  lastFailureCode: text("last_failure_code"),
  reportedState: text("reported_state", { enum: ["healthy", "failing", "late"] }).notNull().default("healthy"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const syncCursors = jobsSchema.table("sync_cursors", {
  source: text("source").primaryKey(),
  cursor: text("cursor").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const syncItems = jobsSchema.table(
  "sync_items",
  {
    source: text("source").notNull(),
    itemId: text("item_id").notNull(),
    status: text("status", { enum: ["pending", "done", "skipped", "failed"] }).notNull(),
    errorCode: text("error_code"),
    attempts: integer("attempts").notNull(),
    resultRef: text("result_ref"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.source, table.itemId] })],
);

export type SyncItemRow = typeof syncItems.$inferSelect;

export const queueState = jobsSchema.table("queue_state", {
  queue: text("queue").primaryKey(),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  lastPauseSeconds: integer("last_pause_seconds"),
  pauseSource: text("pause_source", { enum: ["breaker", "handler", "operator"] }),
  pauseReason: text("pause_reason"),
  pausedUntil: timestamp("paused_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export type QueueStateRow = typeof queueState.$inferSelect;

export const workerHeartbeats = jobsSchema.table("worker_heartbeats", {
  workerId: text("worker_id").primaryKey(),
  beatAt: timestamp("beat_at", { withTimezone: true }),
  prunedAt: timestamp("pruned_at", { withTimezone: true }),
});

export const rateGates = jobsSchema.table(
  "rate_gates",
  {
    queue: text("queue").notNull(),
    rateKey: text("rate_key").notNull(),
    nextAllowedAt: timestamp("next_allowed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.queue, table.rateKey] })],
);

export type RateGateRow = typeof rateGates.$inferSelect;

export const rateClaims = jobsSchema.table("rate_claims", {
  id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
  queue: text("queue").notNull(),
  rateKey: text("rate_key").notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull(),
});

/** `bytea`: `pg` hands a `Buffer`, PGlite a `Uint8Array`; both are `Uint8Array`s. */
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

export const derivedResults = jobsSchema.table(
  "derived_results",
  {
    ownerId: text("owner_id").notNull(),
    build: text("build").notNull(),
    state: text("state").notNull(),
    part: text("part").notNull(),
    day: date("day", { mode: "string" }),
    value: bytea("value").notNull(),
    writtenAt: timestamp("written_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.build, table.state, table.part] })],
);

export const resultReaders = jobsSchema.table(
  "result_readers",
  {
    ownerId: text("owner_id").notNull(),
    reader: text("reader").notNull(),
    lastReadOn: date("last_read_on", { mode: "string" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.reader] })],
);
