// Drizzle view of the module's tables (migrations/). The migrations are the source of truth; this file only types
// the queries.
import { integer, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const draftsSchema = pgSchema("drafts");

export const drafts = draftsSchema.table("drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(),
  subjectId: text("subject_id").notNull(),
  context: jsonb("context").$type<Record<string, unknown>>().notNull(),
  title: text("title"),
  body: text("body").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected", "superseded", "sent", "failed"] }).notNull(),
  version: integer("version").notNull(),
  sendAt: timestamp("send_at", { withTimezone: true }),
  remindAt: timestamp("remind_at", { withTimezone: true }),
  errorCode: text("error_code"),
  externalId: text("external_id"),
  decidedBy: text("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  supersededBy: uuid("superseded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const versions = draftsSchema.table(
  "versions",
  {
    draftId: uuid("draft_id").notNull(),
    version: integer("version").notNull(),
    source: text("source", { enum: ["generated", "added", "revised", "edited"] }).notNull(),
    title: text("title"),
    body: text("body").notNull(),
    feedback: text("feedback"),
    actorId: text("actor_id"),
    model: text("model"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.draftId, table.version] })],
);

export type DraftRow = typeof drafts.$inferSelect;
export type VersionRow = typeof versions.$inferSelect;
