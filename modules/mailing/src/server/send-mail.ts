// Sends one mail through the configured provider, with three rules: it never throws for a failed
// send (every failure is a result), nothing of the mail (address, subject, body, key) reaches a log
// or the result, and `headers` cannot replace the envelope or the sender (a mail's own reply-to is
// the `replyTo` field, checked like `to`; its sender is a name of `mailing({ senders })`, never an
// address). Attachments go only to a provider that declares it delivers them, and a
// log line describes them by count, content type and size, never by name or content. List mail (any kind but `transactional`) also gets a signed unsubscribe
// link in a footer and the RFC 8058 headers, and is refused for a recipient who unsubscribed.
import { err, type Err, ok, type Ok, selectMessages, type SoftureConfig } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { getContentTypeEssence } from "../attachments.js";
import {
  TRANSACTIONAL_KIND,
  type FindSentOutcome,
  type MailAttachment,
  type MailingErrorCode,
  type MailProvider,
  type OutgoingMail,
  type ProviderFailureStatus,
  type ProviderMessage,
  type ProviderOutcome,
  type SendMailOptions,
  type SendMailResult,
} from "../contract.js";
import type { MailingMessages } from "../messages/index.js";
import { addHtmlFooter, addTextFooter, getListUnsubscribeHeaders } from "./list-mail.js";
import { getMailingModule, getMailingOptions } from "./options.js";
import { isSuppressed } from "./suppressions.js";
import {
  buildUnsubscribeLinks,
  EMAIL_KEY_SECRET_ENV,
  MIN_EMAIL_KEY_SECRET_LENGTH,
  MIN_UNSUBSCRIBE_SECRET_LENGTH,
  readEmailKeySecret,
  readUnsubscribeSecrets,
  UNSUBSCRIBE_SECRET_ENV,
  type Env,
} from "./unsubscribe-link.js";
import { validateMail, type ValidMail } from "./validate-mail.js";

/**
 * What `sendMail` needs: the app's configuration and, for list mail, the database handle (the
 * suppression check reads it). Transactional mail needs no `db`.
 */
export interface MailContext {
  readonly config: SoftureConfig;
  readonly db?: Queryable;
}

/**
 * Sends `mail` and resolves with the provider's message id or a `mailing.*` code:
 * `invalid_input` (fix the input), `rejected` (do not retry), `unavailable` (retry later with the
 * same `idempotencyKey`), `suppressed` (a list mail to someone who unsubscribed; do not retry),
 * `provider_refused` / `quota_exceeded` (the account cannot send: stop, fix or wait, then retry). A
 * failure the provider answered with an HTTP status carries it as `httpStatus`, and the wait it asked for
 * (`Retry-After`) as `retryAfterSeconds`.
 * Throws only when the module is not enabled, or for list mail without `context.db`.
 */
export async function sendMail(context: MailContext, mail: OutgoingMail, options: SendMailOptions = {}): Promise<SendMailResult> {
  const { provider: configured, timeoutMs, attachments: limits } = getMailingOptions(context.config);

  const validation = validateMail(mail, options, limits);
  if (!validation.ok) {
    logFailure(configured, "mailing.invalid_input", { fields: validation.fields });
    return err("mailing.invalid_input");
  }
  const valid = validation.value;
  const route = resolveRoute(context.config, valid);
  if (route === null) return refuseRoute(configured, valid);
  const { provider } = route;
  if (!canCarryAttachments(provider, valid)) return refuseAttachments(provider, valid);
  const secret = readUnsubscribeSecrets().current;
  if (valid.kind !== TRANSACTIONAL_KIND) {
    const refusal = await checkListMail(context, valid, secret);
    if (refusal !== null) {
      logFailure(provider, refusal.error, { cause: refusal.cause, attachments: valid.attachments });
      return err(refusal.error);
    }
  }

  return deliver(provider, composeMessage(context.config, valid, secret), timeoutMs);
}

/**
 * `sendMail` without the suppression check, for `softure-mail test` without a database: its recipient is always the
 * operator's own `testAddress`. List mail still needs the secret. Internal: not exported from `/server`, so no app
 * code can send list mail to a real recipient past the suppression list.
 */
export async function sendMailUnchecked(config: SoftureConfig, mail: OutgoingMail, options: SendMailOptions = {}): Promise<SendMailResult> {
  const { provider: configured, timeoutMs, attachments: limits } = getMailingOptions(config);
  const validation = validateMail(mail, options, limits);
  if (!validation.ok) {
    logFailure(configured, "mailing.invalid_input", { fields: validation.fields });
    return err("mailing.invalid_input");
  }
  const route = resolveRoute(config, validation.value);
  if (route === null) return refuseRoute(configured, validation.value);
  const { provider } = route;
  if (!canCarryAttachments(provider, validation.value)) return refuseAttachments(provider, validation.value);
  const secret = readUnsubscribeSecrets().current;
  const missing = validation.value.kind === TRANSACTIONAL_KIND ? null : findMissingListSecret(secret, process.env);
  if (missing !== null) {
    logFailure(provider, "mailing.unavailable", { cause: missing, attachments: validation.value.attachments });
    return err("mailing.unavailable");
  }
  return deliver(provider, composeMessage(config, validation.value, secret), timeoutMs);
}

/**
 * Asks the mail's provider (its mailbox's, or the configured one) whether it already sent the mail with this
 * idempotency key, when the provider can tell (`MailProvider.findSent`). `unknown` for an invalid mail, an unknown
 * route, a provider without `findSent`, and any failure or timeout of the lookup: the caller then sends.
 */
export async function findSentMail(config: SoftureConfig, input: { readonly mail: OutgoingMail; readonly idempotencyKey: string; readonly sentAfter: Date }): Promise<FindSentOutcome> {
  const { timeoutMs, attachments: limits } = getMailingOptions(config);
  const validation = validateMail(input.mail, { idempotencyKey: input.idempotencyKey }, limits);
  if (!validation.ok) return { status: "unknown" };
  const route = resolveRoute(config, validation.value);
  if (route?.provider.findSent === undefined) return { status: "unknown" };
  const lookup = { idempotencyKey: input.idempotencyKey, to: validation.value.to, sentAfter: input.sentAfter };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<FindSentOutcome>((resolve) => {
    timer = setTimeout(() => {
      controller.abort(new DOMException("mailing: the provider did not answer in time", "TimeoutError"));
      resolve({ status: "unknown" });
    }, timeoutMs);
  });
  const finding = route.provider.findSent(lookup, { signal: controller.signal }).then(readFindSent, (): FindSentOutcome => ({ status: "unknown" }));
  try {
    return await Promise.race([finding, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function readFindSent(outcome: unknown): FindSentOutcome {
  if (typeof outcome !== "object" || outcome === null) return { status: "unknown" };
  const { status, id, threadId, messageId } = outcome as { status?: unknown; id?: unknown; threadId?: unknown; messageId?: unknown };
  if (status === "none") return { status };
  if (status !== "found" || !isProviderId(id)) return { status: "unknown" };
  return { status, id, ...(isProviderId(threadId) ? { threadId } : {}), ...(isProviderId(messageId) ? { messageId } : {}) };
}

/** Hands `message` to the provider and maps its outcome to the result, logging a failure. */
async function deliver(provider: MailProvider, message: ProviderMessage, timeoutMs: number): Promise<SendMailResult> {
  const outcome = await callProvider(provider, message, timeoutMs);
  if (outcome.status === "sent") {
    const { id, threadId, messageId } = outcome;
    return ok({ id, provider: provider.name, ...(threadId === undefined ? {} : { threadId }), ...(messageId === undefined ? {} : { messageId }) });
  }
  const code = FAILURE_CODES[outcome.status];
  logFailure(provider, code, { status: outcome.httpStatus, attachments: message.attachments ?? [] });
  return {
    ...err(code),
    ...(outcome.httpStatus === undefined ? {} : { httpStatus: outcome.httpStatus }),
    ...(outcome.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: outcome.retryAfterSeconds }),
  };
}

/** False for a mail with attachments and a provider that does not declare it delivers them. */
function canCarryAttachments(provider: MailProvider, mail: ValidMail): boolean {
  return mail.attachments.length === 0 || provider.supportsAttachments === true;
}

/**
 * The sender of `mail`: its named sender of `mailing({ senders })`, `from` when it names none, or `null` when the name
 * is not configured (the mail must not go out: a request cannot pick a sender the app does not have).
 */
export function resolveSender(config: SoftureConfig, mail: Pick<ValidMail, "sender" | "mailbox">): string | null {
  return resolveRoute(config, mail)?.from ?? null;
}

/** Where a mail goes out: the provider and the sender address. */
export interface MailRoute {
  readonly provider: MailProvider;
  readonly from: string;
}

/**
 * The provider and sender of `mail`: its mailbox of `mailing({ mailboxes })`, else the configured provider with its
 * named sender or `from`. `null` when the mailbox or the sender is not configured (the mail must not go out).
 */
export function resolveRoute(config: SoftureConfig, mail: Pick<ValidMail, "sender" | "mailbox">): MailRoute | null {
  const { provider, from, senders = {}, mailboxes = {} } = getMailingOptions(config);
  if (mail.mailbox !== null) {
    const mailbox = Object.hasOwn(mailboxes, mail.mailbox) ? mailboxes[mail.mailbox] : undefined;
    return mailbox === undefined ? null : { provider: mailbox.provider, from: mailbox.from };
  }
  if (mail.sender === null) return { provider, from };
  const sender = Object.hasOwn(senders, mail.sender) ? senders[mail.sender] : undefined;
  return sender === undefined ? null : { provider, from: sender };
}

function refuseRoute(provider: MailProvider, mail: ValidMail): SendMailResult {
  logFailure(provider, "mailing.invalid_input", { fields: [mail.mailbox === null ? "sender" : "mailbox"], attachments: mail.attachments });
  return err("mailing.invalid_input");
}

function refuseAttachments(provider: MailProvider, mail: ValidMail): SendMailResult {
  logFailure(provider, "mailing.invalid_input", { fields: ["attachments"], cause: "provider_without_attachments", attachments: mail.attachments });
  return err("mailing.invalid_input");
}

/** The secret list mail lacks: the one that signs unsubscribe links, or the one that keys the recipient. */
export type MissingListSecret = "no_unsubscribe_secret" | "no_email_key_secret";

/** Which secret a list mail lacks, or `null` when both are set. */
function findMissingListSecret(unsubscribeSecret: string | null, env: Env = process.env): MissingListSecret | null {
  if (unsubscribeSecret === null) return "no_unsubscribe_secret";
  return readEmailKeySecret(env) === null ? "no_email_key_secret" : null;
}

/** Why `previewMail` cannot render a mail: invalid input (with the fields), or list mail without a secret it needs. */
export type MailPreviewFailure =
  | (Err<"mailing.invalid_input"> & { readonly fields: readonly string[] })
  | (Err<"mailing.unavailable"> & { readonly cause: MissingListSecret });

export type MailPreviewResult = Ok<ProviderMessage> | MailPreviewFailure;

export interface PreviewMailOptions extends SendMailOptions {
  /** Where the unsubscribe and email key secrets are read. Default: `process.env`. */
  readonly env?: Env;
}

/**
 * Exactly what `sendMail` would hand the provider for `mail`: the sender, the reply-to, the attachments, and for list
 * mail the footer with a link signed for `mail.to` and the RFC 8058 headers. Sends nothing, logs nothing and needs no
 * database: it does not check the suppression list, so it renders a mail `sendMail` would refuse as suppressed, nor
 * whether the provider delivers attachments.
 * The links in it are credentials for `mail.to`. Throws only when the module is not enabled.
 */
export function previewMail(config: SoftureConfig, mail: OutgoingMail, options: PreviewMailOptions = {}): MailPreviewResult {
  const { env, ...sendOptions } = options;
  const validation = validateMail(mail, sendOptions, getMailingOptions(config).attachments);
  if (!validation.ok) return { ...err("mailing.invalid_input"), fields: validation.fields };
  if (resolveSender(config, validation.value) === null) return { ...err("mailing.invalid_input"), fields: [validation.value.mailbox === null ? "sender" : "mailbox"] };
  const secret = readUnsubscribeSecrets(env).current;
  const missing = validation.value.kind === TRANSACTIONAL_KIND ? null : findMissingListSecret(secret, env);
  if (missing !== null) return { ...err("mailing.unavailable"), cause: missing };
  return ok(composeMessage(config, validation.value, secret, env));
}

const FAILURE_CODES: Readonly<Record<ProviderFailureStatus, MailingErrorCode>> = {
  rejected: "mailing.rejected",
  unavailable: "mailing.unavailable",
  refused: "mailing.provider_refused",
  quota_exceeded: "mailing.quota_exceeded",
};

type ListMailRefusal = { readonly error: "mailing.suppressed" | "mailing.unavailable"; readonly cause: string };

/**
 * Why a list mail must not go out, or `null` when it may. Fails closed: without the secret, or when the suppression
 * list cannot be read, nothing is sent.
 */
async function checkListMail(context: MailContext, mail: ValidMail, secret: string | null): Promise<ListMailRefusal | null> {
  if (context.db === undefined) {
    throw new Error("@softure-ai/mailing: list mail needs the database handle; call sendMail({ config, db }, ...)");
  }
  const missing = findMissingListSecret(secret);
  if (missing === "no_unsubscribe_secret") {
    console.error(`mailing: list mail needs ${UNSUBSCRIBE_SECRET_ENV} (at least ${String(MIN_UNSUBSCRIBE_SECRET_LENGTH)} characters) to sign unsubscribe links`);
    return { error: "mailing.unavailable", cause: missing };
  }
  if (missing === "no_email_key_secret") {
    console.error(`mailing: list mail needs ${EMAIL_KEY_SECRET_ENV} (at least ${String(MIN_EMAIL_KEY_SECRET_LENGTH)} characters) to key the recipient`);
    return { error: "mailing.unavailable", cause: missing };
  }
  try {
    return (await isSuppressed({ db: context.db }, mail.to)) ? { error: "mailing.suppressed", cause: "unsubscribed" } : null;
  } catch {
    // The error text can carry the query parameters, the recipient key among them.
    return { error: "mailing.unavailable", cause: "suppressions_unreadable" };
  }
}

/**
 * The message the provider receives: the resolved sender (see `resolveSender`), the mail's or the configured
 * reply-to, and for list mail the footer and headers signed with `secret` (the caller checked it and the email key
 * secret in `env` are set).
 */
function composeMessage(config: SoftureConfig, mail: ValidMail, secret: string | null, env: Env = process.env): ProviderMessage {
  const { replyTo } = getMailingOptions(config);
  const { idempotencyKey, kind, replyTo: mailReplyTo, sender, mailbox, threadId, attachments, ...content } = mail;
  const from = resolveSender(config, { sender, mailbox });
  // Every caller refused an unknown sender before composing.
  if (from === null) throw new Error("@softure-ai/mailing: composeMessage got a sender the config does not have");
  const envelope = {
    from,
    replyTo: mailReplyTo ?? replyTo ?? null,
    idempotencyKey,
    ...(threadId === null ? {} : { threadId }),
    ...(attachments.length === 0 ? {} : { attachments }),
  };
  if (kind === TRANSACTIONAL_KIND || secret === null) return { ...content, ...envelope };
  const links = buildUnsubscribeLinks(config, mail.to, secret, env);
  // The module factory merged the dictionaries; their shape is the module's own.
  const copy = (selectMessages(getMailingModule(config).messages, config.locale) as MailingMessages).footer;
  return {
    ...envelope,
    to: mail.to,
    subject: mail.subject,
    text: addTextFooter(mail.text, links, copy),
    html: mail.html === null ? null : addHtmlFooter(mail.html, links, copy),
    headers: { ...mail.headers, ...getListUnsubscribeHeaders(links) },
  };
}

/**
 * The provider's outcome, `unavailable` when it throws, answers something else or outlives the
 * timeout. The timer races the provider, so one that ignores its signal cannot hang the caller.
 */
async function callProvider(provider: MailProvider, message: Parameters<MailProvider["send"]>[0], timeoutMs: number): Promise<ProviderOutcome> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ProviderOutcome>((resolve) => {
    timer = setTimeout(() => {
      controller.abort(new DOMException("mailing: the provider did not answer in time", "TimeoutError"));
      resolve({ status: "unavailable" });
    }, timeoutMs);
  });
  const sending = provider
    .send(message, { signal: controller.signal })
    .then(readOutcome, (): ProviderOutcome => ({ status: "unavailable" }));
  try {
    return await Promise.race([sending, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** A provider's answer, narrowed: anything that is not a known outcome reads as `unavailable`. */
function readOutcome(outcome: unknown): ProviderOutcome {
  if (typeof outcome !== "object" || outcome === null) return { status: "unavailable" };
  const { status, id, threadId, messageId, httpStatus, retryAfterSeconds } = outcome as {
    status?: unknown;
    id?: unknown;
    threadId?: unknown;
    messageId?: unknown;
    httpStatus?: unknown;
    retryAfterSeconds?: unknown;
  };
  if (status === "sent") {
    if (typeof id !== "string" || id === "") return { status: "unavailable" };
    return { status, id, ...(isProviderId(threadId) ? { threadId } : {}), ...(isProviderId(messageId) ? { messageId } : {}) };
  }
  if (typeof status === "string" && Object.hasOwn(FAILURE_CODES, status)) {
    return {
      status: status as ProviderFailureStatus,
      ...(isHttpStatus(httpStatus) ? { httpStatus } : {}),
      ...(isRetryAfter(retryAfterSeconds) ? { retryAfterSeconds } : {}),
    };
  }
  return { status: "unavailable" };
}

/** A non-empty id of at most 998 characters (a header line); anything else a provider answers is dropped. */
function isProviderId(value: unknown): value is string {
  return typeof value === "string" && value !== "" && value.length <= 998;
}

/** A provider's `Retry-After` in whole seconds; anything else is dropped. */
function isRetryAfter(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isHttpStatus(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599;
}

/**
 * The module's only log line. Deliberately takes nothing but the provider, the code, a status,
 * field names, a fixed cause and the attachments' content types and sizes: anything added "for
 * diagnosis" is where an address leaks first. Filenames stay out like the subject: they are the
 * app's text and often name a person or an invoice.
 */
function logFailure(
  provider: MailProvider,
  code: MailingErrorCode,
  details: { readonly status?: number; readonly fields?: readonly string[]; readonly cause?: string; readonly attachments?: readonly MailAttachment[] },
): void {
  const parts = [`provider=${provider.name}`, `reason=${code.slice("mailing.".length)}`, `status=${details.status === undefined ? "none" : String(details.status)}`];
  if (details.fields !== undefined) parts.push(`fields=${details.fields.join(",")}`);
  if (details.cause !== undefined) parts.push(`cause=${details.cause}`);
  if (details.attachments !== undefined && details.attachments.length > 0) {
    const attachments = details.attachments.map((attachment) => `${getContentTypeEssence(attachment.contentType)}:${String(attachment.content.byteLength)}`);
    parts.push(`attachments=${attachments.join(",")}`);
  }
  console.error(`mailing: send failed ${parts.join(" ")}`);
}
