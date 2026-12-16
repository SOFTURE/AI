// The options an app passes to `outbound({ ... })` in softure.config.ts, parsed at startup.
import { isMailbox } from "@softure-ai/mailing";
import { z } from "zod";
import type { MailboxProvider, OnReplyHook, ReplyClassifier } from "./contract.js";

/** How long a send claim may stay open before another dispatcher checks the mailbox and takes it over. */
export const DEFAULT_STALE_CLAIM_MS = 15 * 60_000;
/** Attempts a message gets while the mailbox is unavailable before it is closed as rejected. */
export const DEFAULT_MAX_ATTEMPTS = 5;
/** Days a recipient is left alone after a first message before another first message may be queued. */
export const DEFAULT_COOLDOWN_DAYS = 90;
/** The warm-up of a new mailbox: caps by days since its first send (day 0 is that day). */
export const DEFAULT_WARMUP: readonly WarmupStep[] = [
  { untilDay: 3, cap: 5 },
  { untilDay: 7, cap: 10 },
  { untilDay: 14, cap: 20 },
];
/** Lines that start the quoted part of a reply in English mail clients; an app adds its own languages. */
export const DEFAULT_QUOTE_MARKERS: readonly RegExp[] = [/^On .+ wrote:\s*$/, /^-{2,}\s*Original Message\s*-{2,}/i, /^From: .+$/, /^_{5,}$/];
/** A reply that only says it wants no more mail, in English; an app adds its own languages. */
export const DEFAULT_OPT_OUT_PATTERNS: readonly RegExp[] = [
  /^\W*(stop|unsubscribe|remove me)\b/i,
  /\b(not interested|no thanks|do not (contact|email|write)|don't (contact|email|write)|take me off|remove me from)\b/i,
];

/** One step of a warm-up: before day `untilDay` the cap is `cap`. */
export interface WarmupStep {
  readonly untilDay: number;
  readonly cap: number;
}

/** The local hours and ISO weekdays a mailbox sends in. */
export interface SendWindow {
  /** `HH:MM`, local. */
  readonly start: string;
  /** `HH:MM`, local, after `start`. */
  readonly end: string;
  /** ISO weekdays, 1 (Monday) to 7 (Sunday). */
  readonly days: readonly number[];
}

const CLOCK = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const MAILBOX_ID = /^[a-z][a-z0-9-]{0,31}$/;

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function isMailboxProvider(value: unknown): value is MailboxProvider {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.kind === "string" &&
    ["send", "findSentMessage", "getCursor", "listChanges", "getMessage"].every((name) => typeof candidate[name] === "function")
  );
}

const windowSchema = z
  .strictObject({
    start: z.string().regex(CLOCK, "must be HH:MM"),
    end: z.string().regex(CLOCK, "must be HH:MM"),
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .refine((days) => new Set(days).size === days.length, "must name each weekday once")
      .default([1, 2, 3, 4, 5]),
  })
  .refine((window) => window.end > window.start, { message: "must be after start", path: ["end"] });

const warmupSchema = z
  .array(z.strictObject({ untilDay: z.number().int().min(1).max(365), cap: z.number().int().min(1).max(2_000) }))
  .refine((steps) => steps.every((step, index) => index === 0 || step.untilDay > (steps[index - 1]?.untilDay ?? 0)), "untilDay must grow step by step");

const mailboxSchema = z.strictObject({
  /** The mailbox's id in the module's tables and calls: lowercase letters, digits and `-`, e.g. `sales`. */
  id: z.string().regex(MAILBOX_ID, "must be lowercase letters, digits and -, starting with a letter, at most 32 characters"),
  /** The sender: `Name <address>` of the connected mailbox. */
  from: z.string().trim().refine(isMailbox, "must be an address or Name <address>, e.g. Ann <ann@example.com>"),
  /** The mailbox adapter: `gmailMailbox({ ... })` from `/gmail`, or `createFakeMailbox()` from `/testing`. */
  provider: z.custom<MailboxProvider>(isMailboxProvider, "must be a mailbox provider such as gmailMailbox()"),
  /** The IANA time zone of the send window, e.g. `Europe/Warsaw`. */
  timeZone: z.string().refine(isTimeZone, "must be an IANA time zone such as Europe/Warsaw"),
  /** When messages go out. Default 09:00 to 16:00, Monday to Friday. */
  window: windowSchema.prefault({ start: "09:00", end: "16:00" }),
  /** Messages a day once the mailbox is warm, first messages and follow-ups together. */
  dailyCap: z.number().int().min(1).max(2_000),
  /** The warm-up steps; `[]` for a mailbox that is already warm. */
  warmup: warmupSchema.default([...DEFAULT_WARMUP]),
  /** At least this many minutes between two sends. Default 3. */
  minGapMinutes: z.number().int().min(0).max(240).default(3),
  /** Text appended to every plain text body after `-- `. */
  signature: z.string().max(2_000).optional(),
});

export const outboundOptionsSchema = z
  .strictObject({
    mailboxes: z
      .array(mailboxSchema)
      .min(1)
      .refine((mailboxes) => new Set(mailboxes.map((mailbox) => mailbox.id)).size === mailboxes.length, "must not repeat a mailbox id"),
    /** Days after a first message before the same recipient may get another first message. 0 turns it off. */
    cooldownDays: z.number().int().min(0).max(3_650).default(DEFAULT_COOLDOWN_DAYS),
    /** Attempts while the mailbox is unavailable before the message is rejected, 1 to 100. */
    maxAttempts: z.number().int().min(1).max(100).default(DEFAULT_MAX_ATTEMPTS),
    /** How long a send claim may stay open before a dispatcher checks the mailbox and takes it over. 1 minute to 1 day. */
    staleClaimMs: z.number().int().min(60_000).max(24 * 60 * 60_000).default(DEFAULT_STALE_CLAIM_MS),
    /** Extra lines that start a quoted part, e.g. the app's languages; added to the English defaults. */
    quoteMarkers: z.array(z.instanceof(RegExp)).default([]),
    /** Extra opt-out patterns, e.g. the app's languages; added to the English defaults. */
    optOutPatterns: z.array(z.instanceof(RegExp)).default([]),
    /** Replaces the built-in reading of a reply's kind (see `ReplyClassifier`). */
    classifyReply: z.custom<ReplyClassifier>((value) => typeof value === "function", "must be a function").optional(),
    /** Reacts to every new reply in its transaction (see `OnReplyHook`). */
    onReply: z.custom<OnReplyHook>((value) => typeof value === "function", "must be a function").optional(),
  });

export type OutboundOptionsInput = z.input<typeof outboundOptionsSchema>;
export type OutboundOptions = z.output<typeof outboundOptionsSchema>;
export type MailboxOptions = OutboundOptions["mailboxes"][number];
