// The options an app passes to `mailing({ ... })` in softure.config.ts, parsed at startup.
import type { Err, ErrorCode, Ok } from "@softure-ai/core";
import { z } from "zod";
import { isMailbox, isMailKind, isSingleAddress } from "./address.js";
import { DEFAULT_ATTACHMENT_CONTENT_TYPES, DEFAULT_MAX_ATTACHMENTS, getContentTypeEssence, isContentType, MAX_ATTACHMENT_BYTES } from "./attachments.js";
import { isRecipientGroup, OTHER_RECIPIENT_GROUP, OWN_RECIPIENT_GROUP } from "./recipient-groups.js";
import type {
  CampaignRecipientFilter,
  CampaignRecipientSource,
  LegacyUnsubscribe,
  MailboxReader,
  MailProvider,
  OnReplyHook,
  OnUnsubscribedHook,
  OutreachHookContext,
  ReplyClassifier,
} from "./contract.js";

export const DEFAULT_TIMEOUT_MS = 10_000;
/** How long a delivery claim may stay open before another sender may take it over (and send again, same key). */
export const DEFAULT_STALE_CLAIM_MS = 15 * 60_000;
/**
 * How old a claim may get before it is "uncertain" and never taken over by itself: its send may have gone out, and
 * the provider may have forgotten the idempotency key (Resend keeps one for 24 hours), so a retake could mail twice.
 */
export const DEFAULT_UNCERTAIN_CLAIM_MS = 23 * 60 * 60_000;
/**
 * Claims a delivery gets before `mailing.unavailable` becomes its final outcome. A short outage across a few runs is
 * ridden out, while a provider that keeps failing on one mail does not keep it open forever.
 */
export const DEFAULT_MAX_ATTEMPTS = 5;

/** Query names the signed link and the page use; a legacy link cannot claim them. */
const RESERVED_LINK_PARAMS: ReadonlySet<string> = new Set(["r", "status"]);
const LINK_PARAM = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;

const MAX_LINK_PARAMS = 8;

/** A name of `mailing({ senders })`, the value of `OutgoingMail.sender`: a letter, then letters, digits, `_` or `-`. */
export const SENDER_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;

const sendersSchema = z
  .record(z.string(), z.string().trim().refine(isMailbox, "must be an address or Name <address>, e.g. Alerts <alerts@example.com>"))
  .refine((senders) => Object.keys(senders).every((name) => SENDER_NAME.test(name)), "every name must be a letter, then letters, digits, _ or -, at most 32 characters");
/** A name of `mailing({ mailboxes })`, the value of `OutgoingMail.mailbox`: the same shape as a sender name. */
export const MAILBOX_ID = SENDER_NAME;

/** Days a recipient is left alone after a first one-to-one mail before another first mail may be queued. */
export const DEFAULT_OUTREACH_COOLDOWN_DAYS = 90;

/** One step of a warm-up: before day `untilDay` (days since the mailbox's first one-to-one send) the cap is `cap`. */
export interface WarmupStep {
  readonly untilDay: number;
  readonly cap: number;
}

/** The warm-up of a new mailbox: caps by days since its first one-to-one send (day 0 is that day). */
export const DEFAULT_WARMUP: readonly WarmupStep[] = [
  { untilDay: 3, cap: 5 },
  { untilDay: 7, cap: 10 },
  { untilDay: 14, cap: 20 },
];

const CLOCK_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Whether a text is a real `YYYY-MM-DD` day (not `2026-02-30`). */
function isCalendarDay(value: string): boolean {
  if (!CALENDAR_DAY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    // Intl throws a RangeError for a name it does not know: the option is refused.
    return false;
  }
}

const sendWindowSchema = z
  .strictObject({
    /** `HH:MM`, local. */
    start: z.string().regex(CLOCK_TIME, "must be HH:MM"),
    /** `HH:MM`, local, after `start`. */
    end: z.string().regex(CLOCK_TIME, "must be HH:MM"),
    /** ISO weekdays, 1 (Monday) to 7 (Sunday). Default Monday to Friday. */
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .refine((days) => new Set(days).size === days.length, "must name each weekday once")
      .default([1, 2, 3, 4, 5]),
  })
  .refine((window) => window.end > window.start, { message: "must be after start", path: ["end"] });

/** The local hours and weekdays a mailbox sends one-to-one mail in. */
export type SendWindow = z.output<typeof sendWindowSchema>;

const warmupSchema = z
  .array(z.strictObject({ untilDay: z.number().int().min(1).max(365), cap: z.number().int().min(1).max(2_000) }))
  .refine((steps) => steps.every((step, index) => index === 0 || step.untilDay > (steps[index - 1]?.untilDay ?? 0)), "untilDay must grow step by step");

export const mailboxPacingSchema = z.strictObject({
  /** The IANA time zone of the send window and of the day the cap counts, e.g. `Europe/Warsaw`. */
  timeZone: z.string().refine(isTimeZone, "must be an IANA time zone such as Europe/Warsaw"),
  /** When one-to-one mail goes out. Default 09:00 to 16:00, Monday to Friday. */
  window: sendWindowSchema.prefault({ start: "09:00", end: "16:00" }),
  /** One-to-one mails a day once the mailbox is warm, first mails and follow-ups together. */
  dailyCap: z.number().int().min(1).max(2_000),
  /** The warm-up steps; `[]` for a mailbox that is already warm. Default `DEFAULT_WARMUP`. */
  warmup: warmupSchema.default([...DEFAULT_WARMUP]),
  /** At least this many minutes between two sends. Default 3. */
  minGapMinutes: z.number().int().min(0).max(240).default(3),
  /**
   * Days with no one-to-one mail, `YYYY-MM-DD` local to `timeZone` (public holidays, one-off days off); the same
   * format as `@softure-ai/drafts` `workingDays.holidays`. The warm-up's day count goes on through them. Default `[]`.
   */
  holidays: z.array(z.string().refine(isCalendarDay, "must be a YYYY-MM-DD day")).max(1_000).default([]),
});

const mailboxSchema = z.strictObject({
  /** The sending account's address: `ann@example.com` or `Ann Smith <ann@example.com>`. */
  from: z.string().trim().refine(isMailbox, "must be an address or Name <address>, e.g. Ann <ann@example.com>"),
  /** The adapter that sends from this account, e.g. `gmail({ getAccessToken })` or `smtp({ ... })`. */
  provider: z.custom<MailProvider>((value) => isMailProvider(value), "must be a mail provider such as gmail()"),
  /** Reads the account's replies, e.g. `gmailReader({ getAccessToken })`. Without it, replies are not read. */
  reader: z.custom<MailboxReader>((value) => isMailboxReader(value), "must be a mailbox reader such as gmailReader()").optional(),
  /** Paces one-to-one mail (`queueOutreach`) from this account. Without it the mailbox takes no one-to-one mail. */
  pacing: mailboxPacingSchema.optional(),
});

/** A mailbox of `mailing({ mailboxes })`, parsed. */
export type MailboxOptions = z.output<typeof mailboxSchema>;
/** The pacing of a mailbox, parsed. */
export type MailboxPacing = z.output<typeof mailboxPacingSchema>;
/** The pacing of a mailbox as an app writes it (`mailboxes.<id>.pacing`), before the defaults. */
export type MailboxPacingInput = z.input<typeof mailboxPacingSchema>;

/**
 * Reads a mailbox's pacing for one run of the dispatcher or the budget (the owner edits it at run time); `null` keeps
 * the mailbox's static `pacing`. Parsed like `mailboxes.<id>.pacing`. Set in `mailing({ outreach: { resolvePacing } })`.
 */
export type PacingResolver = (mailbox: string, ctx: OutreachHookContext) => Promise<MailboxPacingInput | null> | MailboxPacingInput | null;

const outreachOptionsSchema = z.strictObject({
  /** Days after a first one-to-one mail before the same recipient may get another first mail; 0 turns it off. */
  cooldownDays: z.number().int().min(0).max(3_650).default(DEFAULT_OUTREACH_COOLDOWN_DAYS),
  /** Extra lines that start the quoted part of a reply, e.g. the app's languages; added to `DEFAULT_QUOTE_MARKERS`. */
  quoteMarkers: z.array(z.instanceof(RegExp)).default([]),
  /** Extra opt-out patterns, e.g. the app's languages; added to `DEFAULT_OPT_OUT_PATTERNS`. */
  optOutPatterns: z.array(z.instanceof(RegExp)).default([]),
  /** Replaces the built-in reading of a reply's kind (see `ReplyClassifier`). */
  classifyReply: z.custom<ReplyClassifier>((value) => typeof value === "function", "must be a function").optional(),
  /** Reacts to every new reply in its transaction (see `OnReplyHook`). */
  onReply: z.custom<OnReplyHook>((value) => typeof value === "function", "must be a function").optional(),
  /** The pacing of each run, read on every dispatch and budget (see `PacingResolver`); cap and warm-up stay per mailbox. */
  resolvePacing: z.custom<PacingResolver>((value) => typeof value === "function", "must be a function").optional(),
});

const mailboxesSchema = z
  .record(z.string(), mailboxSchema)
  .refine((mailboxes) => Object.keys(mailboxes).every((id) => MAILBOX_ID.test(id)), "every id must be a letter, then letters, digits, _ or -, at most 32 characters");

const linkParamNames = z.array(z.string().regex(LINK_PARAM, "must be a query name: a letter, then letters, digits, _ or -, at most 32 characters"));

/** Both forms of `params`, normalised to required and optional names, with the limits on all names together. */
const legacyParamsSchema = z
  .union([linkParamNames.min(1), z.strictObject({ required: linkParamNames.min(1), optional: linkParamNames.default([]) })])
  .transform((params) => (Array.isArray(params) ? { required: params, optional: [] } : params))
  .refine(({ required, optional }) => required.length + optional.length <= MAX_LINK_PARAMS, `must name at most ${String(MAX_LINK_PARAMS)} parameters`)
  .refine(({ required, optional }) => new Set([...required, ...optional]).size === required.length + optional.length, "must not repeat a name")
  .refine(
    ({ required, optional }) => [...required, ...optional].every((param) => !RESERVED_LINK_PARAMS.has(param)),
    "must not use r or status: the signed link and the page own them",
  );

const legacyUnsubscribeSchema = z.strictObject({
  params: legacyParamsSchema,
  verify: z.custom<LegacyUnsubscribe["verify"]>((value) => typeof value === "function", "must be a function"),
});

const HOUR_MS = 60 * 60_000;

/** The role check of the admin page and its action, from `@softure-ai/auth/next`. */
export interface MailingPanelGuard {
  readonly requireRole: (role: string) => Promise<unknown>;
  readonly authorizeRole: (role: string) => Promise<Ok<{ readonly id: string }> | Err<ErrorCode>>;
}

function isPanelGuard(value: unknown): value is MailingPanelGuard {
  if (typeof value !== "object" || value === null) return false;
  const guard = value as Partial<Record<keyof MailingPanelGuard, unknown>>;
  return typeof guard.requireRole === "function" && typeof guard.authorizeRole === "function";
}

const mailKind = z.string().refine(isMailKind, "must be a kebab-case mail kind such as newsletter");

/** Alias to kind; an alias never names a kind another alias points at, so one lookup resolves it. */
const kindAliasesSchema = z
  .record(mailKind, mailKind)
  .refine((aliases) => Object.keys(aliases).every((alias) => !Object.values(aliases).includes(alias)), "must not use a kind as an alias: aliases resolve in one step");

function isMailProvider(value: unknown): value is MailProvider {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { name?: unknown; send?: unknown };
  return typeof candidate.name === "string" && candidate.name !== "" && typeof candidate.send === "function";
}

function isMailboxReader(value: unknown): value is MailboxReader {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<Record<keyof MailboxReader, unknown>>;
  return (
    typeof candidate.name === "string" &&
    candidate.name !== "" &&
    typeof candidate.getCursor === "function" &&
    typeof candidate.listChanges === "function" &&
    typeof candidate.getMessage === "function" &&
    (candidate.listReceivedSince === undefined || typeof candidate.listReceivedSince === "function")
  );
}

const attachmentsOptionsSchema = z.strictObject({
  /** Files per mail, 1 to 100. Default 10. */
  maxCount: z.number().int().min(1).max(100).default(DEFAULT_MAX_ATTACHMENTS),
  /** Raw bytes of all attachments of one mail, at most (and by default) 28,000,000: about 37.3 MB base64. */
  maxTotalBytes: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES).default(MAX_ATTACHMENT_BYTES),
  /**
   * The content types an attachment may have, e.g. `["application/pdf"]`; replaces the default list
   * (`DEFAULT_ATTACHMENT_CONTENT_TYPES`). Compared without parameters and case.
   */
  contentTypes: z
    .array(z.string().trim().refine(isContentType, "must be a MIME type such as application/pdf"))
    .min(1)
    .transform((types) => [...new Set(types.map(getContentTypeEssence))])
    .default([...DEFAULT_ATTACHMENT_CONTENT_TYPES]),
});

const recipientGroupsSchema = z
  .record(z.string(), z.array(z.string().trim().toLowerCase().min(1)).min(1))
  .refine((groups) => Object.keys(groups).every(isRecipientGroup), "every group name must be kebab-case, at most 32 characters, e.g. free-mail")
  .refine((groups) => !Object.hasOwn(groups, OWN_RECIPIENT_GROUP) && !Object.hasOwn(groups, OTHER_RECIPIENT_GROUP), "must not name own or other: the module sets them");

export const mailingOptionsSchema = z.strictObject({
  /** The auth role that may open the admin page (`MailingPage`) and cancel queued one-to-one mail. */
  panelRole: z.string().min(1).default("admin"),
  /**
   * `{ requireRole, authorizeRole }` from `@softure-ai/auth/next`. Without it the admin page is not found and its action
   * is refused.
   */
  panelGuard: z.custom<MailingPanelGuard>(isPanelGuard, "must be { requireRole, authorizeRole } from @softure-ai/auth/next").optional(),
  /**
   * The sender of every mail: `hello@example.com` or `Plan <hello@example.com>`. It must be on a
   * domain the provider signs (DKIM), or DMARC rejects the mail.
   */
  from: z.string().trim().refine(isMailbox, "must be an address or Name <address>, e.g. Plan <hello@example.com>"),
  /**
   * Named extra senders a mail picks with `OutgoingMail.sender`, e.g. `{ alerts: "App <alerts@example.com>" }`. Each
   * is validated like `from` and must sit on a domain the provider signs; `softure-mail dns` checks every one.
   */
  senders: sendersSchema.optional(),
  /**
   * Named sending accounts, each with its own provider, e.g. a person's Gmail for one-to-one mail:
   * `{ sales: { from: "Ann <ann@example.com>", provider: gmail({ getAccessToken }) } }`. A mail picks one with
   * `OutgoingMail.mailbox`; without it a mail goes through `provider` from `from` or a sender.
   */
  mailboxes: mailboxesSchema.optional(),
  /** One-to-one mail from the mailboxes (`queueOutreach`): the cooldown between first mails to one recipient. */
  outreach: outreachOptionsSchema.prefault({}),
  /** Where replies go; may sit on another domain than `from` (DMARC does not check it). */
  replyTo: z.string().trim().refine(isSingleAddress, "must be one address, e.g. support@example.com").optional(),
  /**
   * The only address `softure-mail test` sends to, e.g. the operator's inbox. Without it the command refuses to send,
   * so a test never reaches a customer.
   */
  testAddress: z.string().trim().refine(isSingleAddress, "must be one address, e.g. ops@example.com").optional(),
  /**
   * Short names for mail kinds in campaign files and `softure-mail test --kind`, e.g. `{ news: "newsletter" }`. The
   * campaign is stored and sent under the kind the alias names.
   */
  kindAliases: kindAliasesSchema.optional(),
  /** The adapter that delivers mail: `resend()`, or `fakeMailProvider()` from `/testing`. */
  provider: z.custom<MailProvider>(isMailProvider, "must be a mail provider such as resend()"),
  /** How long one send may take before it reads as `mailing.unavailable`. */
  timeoutMs: z.number().int().min(1_000).max(60_000).default(DEFAULT_TIMEOUT_MS),
  /**
   * Reacts to an unsubscribe in its transaction, e.g. `withdrawWaitlistConsents` of
   * `@softure-ai/waitlist/server`, which records the withdrawal in privacy's consent ledger.
   */
  onUnsubscribed: z.custom<OnUnsubscribedHook>((value) => typeof value === "function", "must be a function").optional(),
  /** Verifies unsubscribe links the app sent before it adopted the module (see `LegacyUnsubscribe`). */
  legacyUnsubscribe: legacyUnsubscribeSchema.optional(),
  /**
   * What the one-click route answers for a link that does not verify: 400 (the default), or 200 so the answer never
   * tells whether a token is live. A failure still answers 500, so the mail client retries; the page is unaffected.
   */
  oneClickInvalidLinkStatus: z.union([z.literal(200), z.literal(400)]).default(400),
  /** Decides per recipient whether a campaign goes to them, e.g. by consent scope (see `CampaignRecipientFilter`). */
  filterCampaignRecipient: z.custom<CampaignRecipientFilter>((value) => typeof value === "function", "must be a function").optional(),
  /**
   * Lists a campaign's recipients from the app's data; `softure-mail campaign` uses it when no `--recipients` file
   * is given (see `CampaignRecipientSource`).
   */
  listCampaignRecipients: z.custom<CampaignRecipientSource>((value) => typeof value === "function", "must be a function").optional(),
  /**
   * Claims a delivery gets before `mailing.unavailable` closes it as rejected, 1 to 100; `null` never closes it, for
   * apps that retry on their own schedule. Default 5.
   */
  maxAttempts: z.number().int().min(1).max(100).nullable().default(DEFAULT_MAX_ATTEMPTS),
  /** How long a delivery claim may stay open before another sender takes it over. 1 minute to 23 hours. */
  staleClaimMs: z.number().int().min(60_000).max(23 * HOUR_MS).default(DEFAULT_STALE_CLAIM_MS),
  /**
   * How old a claim may get before it is never taken over by itself (`uncertain`); keep it under the provider's
   * idempotency window. More than `staleClaimMs`, at most 30 days.
   */
  uncertainClaimMs: z.number().int().min(60_000).max(30 * 24 * HOUR_MS).default(DEFAULT_UNCERTAIN_CLAIM_MS),
  /** Limits on attachments: count, total size and allowed content types. Defaults fit Resend's 40 MB cap. */
  attachments: attachmentsOptionsSchema.prefault({}),
  /**
   * The recipient's mailbox provider groups, by domain, that the ledger stores with every delivery for the
   * deliverability rates; replaces `DEFAULT_RECIPIENT_GROUPS` (spread it to extend). `own` and `other` are set by
   * the module.
   */
  recipientGroups: recipientGroupsSchema.optional(),
}).refine((options) => options.uncertainClaimMs > options.staleClaimMs, { message: "must be more than staleClaimMs", path: ["uncertainClaimMs"] });

export type MailingOptionsInput = z.input<typeof mailingOptionsSchema>;
export type MailingOptions = z.output<typeof mailingOptionsSchema>;
