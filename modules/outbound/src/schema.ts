// Drizzle view of the module's tables (migrations/). The migrations are the source of truth; this file only types the
// queries.
import { boolean, date, integer, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const outboundSchema = pgSchema("outbound");

/** A message's state: `queued` (waiting for its slot), `claimed` (being sent), or a final one. */
export type MessageStatus = "queued" | "claimed" | "sent" | "rejected" | "skipped" | "cancelled";

export const messages = outboundSchema.table("messages", {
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
  rfcMessageId: text("rfc_message_id").notNull(),
  status: text("status").$type<MessageStatus>().notNull(),
  attempts: integer("attempts").notNull(),
  notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  sentOn: date("sent_on", { mode: "string" }),
  providerMessageId: text("provider_message_id"),
  providerThreadId: text("provider_thread_id"),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const replies = outboundSchema.table("replies", {
  id: uuid("id").primaryKey(),
  mailbox: text("mailbox").notNull(),
  providerMessageId: text("provider_message_id").notNull(),
  messageId: uuid("message_id").notNull(),
  kind: text("kind").$type<"reply" | "auto-reply" | "bounce" | "opt-out">().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  textBody: text("text_body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const cursors = outboundSchema.table("cursors", {
  mailbox: text("mailbox").primaryKey(),
  cursor: text("cursor").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});
