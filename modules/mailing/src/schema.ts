// Drizzle view of the module's tables (migrations/). The migrations are the source of truth; this
// file only types the queries.
import { boolean, date, doublePrecision, integer, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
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
    /** The recipient's mailbox provider group (`getRecipientGroup`) at the claim; null for older and imported rows. */
    recipientGroup: text("recipient_group"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.scope, table.recipientKey] })],
);

/** A ledger row's state: `pending` (released for a retry), `claimed`, or a final `sent` / `rejected`. */
export type DeliveryStatus = "pending" | "claimed" | "sent" | "rejected";

export const dmarcReports = mailingSchema.table(
  "dmarc_reports",
  {
    orgName: text("org_name").notNull(),
    reportId: text("report_id").notNull(),
    domain: text("domain").notNull(),
    beginAt: timestamp("begin_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    policy: text("policy"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.orgName, table.reportId] })],
);

export const dmarcRecords = mailingSchema.table(
  "dmarc_records",
  {
    orgName: text("org_name").notNull(),
    reportId: text("report_id").notNull(),
    rowIndex: integer("row_index").notNull(),
    sourceIp: text("source_ip").notNull(),
    messageCount: integer("message_count").notNull(),
    disposition: text("disposition").$type<"none" | "quarantine" | "reject">().notNull(),
    dkim: text("dkim").$type<"pass" | "fail">().notNull(),
    spf: text("spf").$type<"pass" | "fail">().notNull(),
    passed: boolean("passed").notNull(),
    headerFrom: text("header_from").notNull(),
  },
  (table) => [primaryKey({ columns: [table.orgName, table.reportId, table.rowIndex] })],
);

/** The kinds of event an app reports about a delivery. */
export type DeliverabilityEventKind = "bounce" | "reply" | "complaint";

export const deliverabilityEvents = mailingSchema.table(
  "deliverability_events",
  {
    kind: text("kind").$type<DeliverabilityEventKind>().notNull(),
    scope: text("scope").notNull(),
    recipientKey: text("recipient_key").notNull(),
    recipientGroup: text("recipient_group").notNull(),
    bounceType: text("bounce_type").$type<"hard" | "soft">(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.kind, table.scope, table.recipientKey] })],
);

/** A health check's state: graded `ok` / `warn` / `bad`, `n/a` below the sample floor, `unknown` when it could not run. */
export type CheckStatus = "ok" | "warn" | "bad" | "n/a" | "unknown";

export const deliverabilityChecks = mailingSchema.table("deliverability_checks", {
  checkId: text("check_id").primaryKey(),
  status: text("status").$type<CheckStatus>().notNull(),
  finding: text("finding").notNull(),
  value: doublePrecision("value"),
  sample: integer("sample"),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
});

/** A one-to-one message's state: waiting, being sent, or one final outcome. */
export type OutreachStatus = "queued" | "claimed" | "sent" | "rejected" | "skipped" | "cancelled";

export const outreachMessages = mailingSchema.table("outreach_messages", {
  id: uuid("id").primaryKey(),
  mailbox: text("mailbox").notNull(),
  scope: text("scope").notNull(),
  recipientKey: text("recipient_key").notNull(),
  toAddress: text("to_address").notNull(),
  /** The message's own sender (`queueOutreach({ from })`); null for the mailbox's `from`. */
  fromAddress: text("from_address"),
  ownerId: text("owner_id"),
  subject: text("subject").notNull(),
  textBody: text("text_body").notNull(),
  htmlBody: text("html_body"),
  followsId: uuid("follows_id"),
  /** The reply this message answers (`queueOutreach({ answers })`); it then also follows that reply's message. */
  answersId: uuid("answers_id"),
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
  /** The reply's sender, lowercase; null when unreadable or stored before migration 0011. */
  fromAddress: text("from_address"),
  /** The reply's own Message-ID without angle brackets; null when it had none. */
  rfcMessageId: text("rfc_message_id"),
  kind: text("kind").$type<ReplyKind>().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  textBody: text("text_body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

/** How the last reply sync of a mailbox ended. */
export type OutreachSyncOutcome = "started" | "ok" | "gap" | "unavailable" | "refused";

export const outreachSyncs = mailingSchema.table("outreach_syncs", {
  mailbox: text("mailbox").primaryKey(),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  outcome: text("outcome").$type<OutreachSyncOutcome>().notNull(),
  gapAt: timestamp("gap_at", { withTimezone: true }),
});
