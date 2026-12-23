// Public API of @softure-ai/mailing: the module factory for softure.config.ts, the provider
// contract, the Resend and Gmail adapters, the MIME builder, types, messages and the tables. Sending, the suppression list, the
// delivery ledger and campaigns are in `@softure-ai/mailing/server` (and `/next` on the registered
// config, with the unsubscribe page and one-click route); the `softure-mail` command is in `/cli`;
// the fake provider for tests is in `/testing`; the SMTP adapter (Node only) is in `/smtp`.
import { defineModule, resolveMigrationsDir } from "@softure-ai/core";
import { mailingMessages } from "./messages/index.js";
import { mailingOptionsSchema } from "./options.js";
import { checkMailingTables } from "./server/health.js";

export const MODULE_ID = "mailing";

/**
 * Enables mail in `softure.config.ts`:
 * `mailing({ from: "Plan <hello@mail.example.com>", replyTo: "support@example.com", provider: resend() })`.
 */
export const mailing = defineModule({
  manifest: {
    id: MODULE_ID,
    version: "0.3.5",
    runtimes: ["node", "workers"],
    dependsOn: { jobs: "*?" },
    dbSchema: "mailing",
    tables: ["suppressions", "campaigns", "deliveries", "dmarc_reports", "dmarc_records", "deliverability_events", "deliverability_checks", "outreach_messages", "outreach_replies", "outreach_syncs"],
    env: [
      {
        name: "RESEND_API_KEY",
        required: false,
        description: "API key of the resend() provider, read on every send; not needed with resend({ apiKey }) or another provider.",
      },
      {
        name: "SMTP_USER",
        required: false,
        description: "Login of the smtp() provider, read on every send; not needed with smtp({ user }) or another provider.",
      },
      {
        name: "SMTP_PASSWORD",
        required: false,
        description: "Password of the smtp() provider (for Google an app password), read on every send; not needed with smtp({ password }) or another provider.",
      },
      {
        name: "SOFTURE_EMAIL_KEY_SECRET",
        required: false,
        description: "Keys every recipient, at least 32 characters; required for list mail, the delivery ledger (deliverOnce, jobs), campaigns and imports; the same value as @softure-ai/privacy's. Never change it: a new value orphans every stored key.",
      },
      {
        name: "MAILING_UNSUBSCRIBE_SECRET",
        required: false,
        description: "Signs and verifies unsubscribe links, at least 32 characters; required to send list mail (any kind but transactional). Never change it without moving the old value to MAILING_UNSUBSCRIBE_SECRET_PREVIOUS.",
      },
      {
        name: "MAILING_UNSUBSCRIBE_SECRET_PREVIOUS",
        required: false,
        description: "The secret before a rotation, at least 32 characters: verifies links in mail already sent, never signs.",
      },
    ],
    switches: [],
    routes: { unsubscribe: "/unsubscribe", oneClick: "/api/mailing/unsubscribe", panel: "/admin/mailing" },
    mount: [
      { kind: "page", path: "app/unsubscribe/page.tsx", export: "UnsubscribePage" },
      { kind: "page", path: "app/admin/mailing/page.tsx", export: "MailingPage" },
      { kind: "route-handler", path: "app/api/mailing/unsubscribe/route.ts", export: "postUnsubscribeRoute" },
      { kind: "route-handler", path: "app/api/mailing/unsubscribe/route.ts", export: "getUnsubscribeRoute" },
    ],
    privacy: { exports: false, deletes: false },
  },
  messages: mailingMessages,
  options: mailingOptionsSchema,
  migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") },
  health: checkMailingTables,
});

export {
  isMailbox,
  isMailKind,
  isSingleAddress,
  LIST_MAIL_HEADERS,
  MAX_ADDRESS_LENGTH,
  MAX_IDEMPOTENCY_KEY_LENGTH,
  MAX_MAIL_KIND_LENGTH,
  MAX_SUBJECT_LENGTH,
  RESERVED_HEADERS,
} from "./address.js";
export {
  DEFAULT_ATTACHMENT_CONTENT_TYPES,
  DEFAULT_MAX_ATTACHMENTS,
  describeAttachments,
  isAttachmentFilename,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_FILENAME_LENGTH,
  type AttachmentLimits,
} from "./attachments.js";
export { HALTING_ERROR_CODES, TRANSACTIONAL_KIND } from "./contract.js";
export type {
  AttachmentSummary,
  CampaignRecipient,
  CampaignRecipientFilter,
  CampaignRecipientSource,
  DeliveryJobErrorCode,
  ChangesOutcome,
  CursorOutcome,
  FindSentOutcome,
  InboundMessage,
  MailboxReader,
  MessageOutcome,
  ReadFailure,
  ReceivedSinceOutcome,
  ReplyKind,
  LegacyUnsubscribe,
  LegacyUnsubscribeParams,
  MailAttachment,
  MailingErrorCode,
  MailingPanelFormState,
  MailProvider,
  OnUnsubscribedHook,
  OutgoingMail,
  OnReplyHook,
  OutreachErrorCode,
  OutreachHookContext,
  ReplyClassifier,
  ReplyEvent,
  ReplyToClassify,
  ProviderFailureStatus,
  ProviderMessage,
  ProviderOutcome,
  SendMailFailure,
  SendMailOptions,
  SendMailResult,
  SentMail,
  SentMailLookup,
  SuppressionSource,
  UnsubscribeErrorCode,
  UnsubscribeEvent,
  VerifiedUnsubscribeLink,
} from "./contract.js";
export { getMailingErrorMessage, mailingMessages, type MailingMessages } from "./messages/index.js";
export {
  DEFAULT_OUTREACH_COOLDOWN_DAYS,
  DEFAULT_STALE_CLAIM_MS,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_UNCERTAIN_CLAIM_MS,
  DEFAULT_WARMUP,
  type MailboxOptions,
  type MailboxPacing,
  type MailboxPacingInput,
  type MailingOptions,
  type MailingOptionsInput,
  type MailingPanelGuard,
  type PacingResolver,
  type SendWindow,
  type WarmupStep,
} from "./options.js";
export {
  countDaysBetween,
  getDayCap,
  getDayOff,
  getDueCount,
  getLocalMoment,
  getSendSlots,
  getWindowMinutes,
  parseClockTime,
  type DayOff,
  type DayOffInput,
  type DueCountInput,
  type LocalMoment,
  type SendSlotsInput,
} from "./pacing.js";
export {
  buildMimeMessage,
  encodeQuotedPrintable,
  ENTITY_REF_HEADER,
  getEntityRefId,
  encodeText,
  formatDate,
  parseMailbox,
  type BuildMimeOptions,
  type MimeMessage,
} from "./mime.js";
export {
  gmail,
  GMAIL_API_URL,
  GMAIL_DAILY_LIMIT_RETRY_SECONDS,
  GMAIL_FIND_SENT_MAX,
  GMAIL_SEND_ENDPOINT,
  type GmailOptions,
  type GmailTokenResult,
} from "./providers/gmail.js";
export { GMAIL_HISTORY_MAX_PAGES, gmailReader, type GmailReaderOptions } from "./providers/gmail-reader.js";
export { classifyReply, DEFAULT_OPT_OUT_PATTERNS, DEFAULT_QUOTE_MARKERS, htmlToText, isAutoReply, isBounce, isDelayNotice, stripQuotedText } from "./replies.js";
export { readRetryAfter, resend, RESEND_API_KEY_ENV, RESEND_ENDPOINT, RESEND_USER_AGENT, type ResendOptions } from "./providers/resend.js";
export { campaigns, deliveries, mailingSchema, suppressions, type DeliveryStatus, type OutreachStatus, type OutreachSyncOutcome } from "./schema.js";
