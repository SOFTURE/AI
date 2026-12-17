// Drizzle view of the module's tables (migrations/). The migrations are the source of truth; this
// file only types the queries.
import { boolean, date, integer, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { ReplyKind } from "./contract.js";

export const mailingSchema = pgSchema("mailing");

export const suppressions = mailingSchema.table("suppressions", {
  recipientKey: text("recipient_key").primaryKey(),
  source: text("source").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const campaigns = mailingSchema.table("campaigns", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  subject: text("subject").notNull(),
  contentHash: text("content_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const deliveries = mailingSchema.table(
  "deliveries",
  {
    scope: text("scope").notNull(),
    recipientKey: text("recipient_key").notNull(),
    kind: text("kind").notNull(),
    campaignId: text("campaign_id"),
    status: text("status").$type<DeliveryStatus>().notNull(),
    attempts: integer("attempts").notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    providerMessageId: text("provider_message_id"),
    reason: text("reason"),
    /** The provider's HTTP status of the last answer that failed or was released; null when there was none. */
    providerStatus: integer("provider_status"),
    /** When `importDeliveries` wrote the row; null for a delivery the module made. */
    importedAt: timestamp("imported_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.scope, table.recipientKey] })],
);

/** A ledger row's state: `pending` (released for a retry), `claimed`, or a final `sent` / `rejected`. */
export type DeliveryStatus = "pending" | "claimed" | "sent" | "rejected";

/** A one-to-one message's state: waiting, being sent, or one final outcome. */
export type OutreachStatus = "queued" | "claimed" | "sent" | "rejected" | "skipped" | "cancelled";

export const outreachMessages = mailingSchema.table("outreach_messages", {
  id: uuid("id").primaryKey(),
  mailbox: text("mailbox").notNull(),
  scope: text("scope").notNull(),
  recipientKey: text("recipient_key").notNull(),
  toAddress: text("to_address").notNull(),
  ownerId: text("owner_id"),
  subject: text("subject").notNull(),
  textBody: text("text_body").notNull(),
  htmlBody: text("html_body"),
  followsId: uuid("follows_id"),
  skipIfReplied: boolean("skip_if_replied").notNull(),
  status: text("status").$type<OutreachStatus>().notNull(),
  attempts: integer("attempts").notNull(),
  notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  sentOn: date("sent_on", { mode: "string" }),
  providerMessageId: text("provider_message_id"),
  providerThreadId: text("provider_thread_id"),
  rfcMessageId: text("rfc_message_id").notNull(),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const outreachReplies = mailingSchema.table("outreach_replies", {
  id: uuid("id").primaryKey(),
  mailbox: text("mailbox").notNull(),
  providerMessageId: text("provider_message_id").notNull(),
  messageId: uuid("message_id").notNull(),
  kind: text("kind").$type<ReplyKind>().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  textBody: text("text_body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});
