// Public API of @softure-ai/outbound: the module factory for softure.config.ts, the mailbox provider contract, the
// pacing functions, types and messages. Queueing, dispatch and reply sync are in `/server`; the Gmail adapter in
// `/gmail`; the jobs handlers in `/jobs`; the fake mailbox for tests in `/testing`.
import { defineModule, resolveMigrationsDir } from "@softure-ai/core";
import { outboundMessages } from "./messages/index.js";
import { outboundOptionsSchema } from "./options.js";
import { checkOutboundTables } from "./server/health.js";

export const MODULE_ID = "outbound";

/**
 * Enables one-to-one mail in `softure.config.ts`:
 * `outbound({ mailboxes: [{ id: "sales", from: "Ann <ann@example.com>", provider: gmailMailbox({ provider: "google" }),
 * timeZone: "Europe/Warsaw", window: { start: "08:00", end: "13:00", days: [1, 2, 3, 4] }, dailyCap: 30 }] })`.
 */
export const outbound = defineModule({
  manifest: {
    id: MODULE_ID,
    version: "0.1.0",
    runtimes: ["node"],
    dependsOn: { jobs: "*", mailing: "*", connections: "*?" },
    dbSchema: "outbound",
    tables: ["messages", "replies", "cursors"],
    env: [],
    switches: [],
    routes: {},
    mount: [],
    privacy: { exports: false, deletes: false },
  },
  messages: outboundMessages,
  options: outboundOptionsSchema,
  migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") },
  health: checkOutboundTables,
});

export { HALTING_ERROR_CODES } from "./contract.js";
export type {
  InboundMessage,
  MailboxChanges,
  MailboxFailure,
  MailboxProvider,
  MailboxSent,
  SentMessageLookup,
  OnReplyHook,
  OutboundContext,
  OutboundErrorCode,
  ReplyClassifier,
  ReplyEvent,
  ReplyKind,
  ReplyToClassify,
} from "./contract.js";
export { getOutboundErrorMessage, outboundMessages, type OutboundMessages } from "./messages/index.js";
export {
  DEFAULT_COOLDOWN_DAYS,
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_OPT_OUT_PATTERNS,
  DEFAULT_QUOTE_MARKERS,
  DEFAULT_STALE_CLAIM_MS,
  DEFAULT_WARMUP,
  type MailboxOptions,
  type OutboundOptions,
  type OutboundOptionsInput,
  type SendWindow,
  type WarmupStep,
} from "./options.js";
export { countDaysBetween, getDayCap, getDueCount, getLocalMoment, getSendSlots, getWindowMinutes, type DueCountInput, type LocalMoment, type SendSlotsInput } from "./pacing.js";
export { cursors, messages, outboundSchema, replies, type MessageStatus } from "./schema.js";
export { classifyReply, isAutoReply, isBounce, stripQuotedText } from "./classify.js";
export { buildRawMessage, createMessageId, encodeHeaderText, formatMailbox, parseMailbox, REFERENCE_HEADER, toBase64Url, type ParsedMailbox, type RawMessageInput } from "./mime.js";
