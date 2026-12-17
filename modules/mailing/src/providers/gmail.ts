// The Gmail API adapter (users.messages.send, https://developers.google.com/workspace/gmail/api/guides/uploads): the
// whole MIME message is uploaded as `message/rfc822` with an OAuth access token of the sending account. The token comes
// from the app, usually a `@softure-ai/connections` OAuth connection; the callbacks are shaped like its
// `getAccessToken` and `replaceRejectedToken` results, so mailing takes no dependency on connections. Only the
// error's `reason` and a retry time in its message are read: the rest of the message can echo the address.
// Gmail replaces the `Message-ID` it is given, so the id to keep is the one it answers; a mail with an idempotency key
// also carries `X-Entity-Ref-ID` (`getEntityRefId(key)`), which Gmail keeps, to find a send whose outcome was lost.
import type { FindSentOutcome, MailProvider, ProviderOutcome, SentMailLookup } from "../contract.js";
import { buildMimeMessage, ENTITY_REF_HEADER, getEntityRefId } from "../mime.js";
import { readRetryAfter } from "./resend.js";

export const GMAIL_SEND_ENDPOINT = "https://gmail.googleapis.com/upload/gmail/v1/users/{userId}/messages/send?uploadType=media";
/** The API base for a send into a thread, reading a sent mail back and searching the sent folder. */
export const GMAIL_API_URL = "https://gmail.googleapis.com/gmail/v1/users/{userId}/";
/** The most sent mails `findSent` reads for one lookup. */
export const GMAIL_FIND_SENT_MAX = 10;

/** A 429 whose retry time is at least this far away is the daily sending limit, not a burst: `quota_exceeded`. */
export const GMAIL_DAILY_LIMIT_RETRY_SECONDS = 3600;

/** An access token, or why there is none: `Ok<{ accessToken }>` or `Err<code>` as `@softure-ai/connections` answers. */
export type GmailTokenResult = { readonly ok: true; readonly value: { readonly accessToken: string } } | { readonly ok: false; readonly error: string };

export interface GmailOptions {
  /**
   * The sending account's access token, with the `gmail.send` scope. With connections:
   * `() => getAccessToken(ctx, { provider: "google" })`.
   */
  readonly getAccessToken: () => Promise<GmailTokenResult>;
  /**
   * A new token after Gmail refused `rejectedToken` (401): one refresh and one retry. With connections:
   * `(rejectedToken) => replaceRejectedToken(ctx, { provider: "google", rejectedToken })`. Without it a 401 is refused.
   */
  readonly replaceRejectedToken?: (rejectedToken: string) => Promise<GmailTokenResult>;
  /** The mailbox to send as. Default `me`, the token's own account. */
  readonly userId?: string;
  /** Default: Gmail's upload endpoint. For a proxy or a test server; `{userId}` is replaced. */
  readonly endpoint?: string;
  /**
   * The token also carries `gmail.readonly` (or `gmail.metadata`): after a send the provider reads the `Message-ID`
   * Gmail gave the mail (Gmail replaces the client's, and a follow-up must answer the real one), and `findSent` looks
   * for a mail in the sent folder before the delivery ledger sends it again. Default `false`: `gmail.send` only.
   */
  readonly readSent?: boolean;
  /** Default: `GMAIL_API_URL`; `{userId}` is replaced. For a test server. */
  readonly apiUrl?: string;
  /** Injected in tests; default: the global `fetch`. */
  readonly fetch?: typeof fetch;
}

/** Token failures that clear up on their own: a refresh that failed for now, or another worker refreshing. */
const RETRYABLE_TOKEN_ERRORS: ReadonlySet<string> = new Set(["connections.refresh_failed", "connections.refresh_in_progress"]);

/** 403 reasons that are a request rate, not the account: retry later. */
export const RATE_REASONS: ReadonlySet<string> = new Set(["rateLimitExceeded", "userRateLimitExceeded"]);

/** 403 reasons that are a spent quota of the Google Cloud project. */
const QUOTA_REASONS: ReadonlySet<string> = new Set(["dailyLimitExceeded", "quotaExceeded"]);

/**
 * Sends through the Gmail API as the account the token belongs to. Gmail sets `From` to it or one of its aliases. A
 * mail with `threadId` goes into that conversation (the JSON endpoint, since the upload endpoint takes no thread).
 */
export function gmail(options: GmailOptions): MailProvider {
  const userId = encodeURIComponent(options.userId ?? "me");
  const endpoint = (options.endpoint ?? GMAIL_SEND_ENDPOINT).replace("{userId}", userId);
  const apiUrl = (options.apiUrl ?? GMAIL_API_URL).replace("{userId}", userId);
  const call = createAuthorizedCall(options);

  const provider: MailProvider = {
    name: "gmail",
    supportsAttachments: true,
    send: async (message, { signal }) => {
      const raw = buildMimeMessage(message).raw;
      const request =
        message.threadId === undefined
          ? { url: endpoint, contentType: "message/rfc822", body: raw }
          : { url: `${apiUrl}messages/send`, contentType: "application/json", body: JSON.stringify({ raw: toBase64Url(raw), threadId: message.threadId }) };
      const answer = await call((accessToken) => sendRequest(options.fetch ?? fetch, { ...request, method: "POST", accessToken, signal }));
      if (answer.status === "token_failure") return answer.outcome;
      const outcome = await readOutcome(answer.response);
      if (outcome.status !== "sent" || options.readSent !== true) return outcome;
      const messageId = await readMessageId(call, options, { apiUrl, id: outcome.id, signal });
      return messageId === null ? outcome : { ...outcome, messageId };
    },
  };
  if (options.readSent !== true) return provider;
  return {
    ...provider,
    findSent: (lookup, { signal }) => findSentMail(call, options, { apiUrl, lookup, signal }),
  };
}

export type AuthorizedAnswer = { readonly status: "answered"; readonly response: Response } | { readonly status: "token_failure"; readonly outcome: ProviderOutcome };
export type AuthorizedCall = (request: (accessToken: string) => Promise<Response>) => Promise<AuthorizedAnswer>;

/** The token callbacks of `GmailOptions`, shared by the sender and the reader. */
export type GmailTokenOptions = Pick<GmailOptions, "getAccessToken" | "replaceRejectedToken">;

/** Runs a request with the account's token: on a 401, one replaced token and one retry. */
export function createAuthorizedCall(options: GmailTokenOptions): AuthorizedCall {
  return async (request) => {
    const token = await options.getAccessToken();
    if (!token.ok) return { status: "token_failure", outcome: readTokenFailure(token.error) };
    const first = await request(token.value.accessToken);
    if (first.status !== 401 || options.replaceRejectedToken === undefined) return { status: "answered", response: first };
    const replaced = await options.replaceRejectedToken(token.value.accessToken);
    if (!replaced.ok) return { status: "token_failure", outcome: readTokenFailure(replaced.error) };
    if (replaced.value.accessToken === token.value.accessToken) return { status: "answered", response: first };
    return { status: "answered", response: await request(replaced.value.accessToken) };
  };
}

export interface SendRequest {
  readonly url: string;
  readonly method: "GET" | "POST";
  readonly contentType?: string;
  readonly body?: string;
  readonly accessToken: string;
  readonly signal: AbortSignal;
}

export async function sendRequest(fetchImpl: typeof fetch, request: SendRequest): Promise<Response> {
  return fetchImpl(request.url, {
    method: request.method,
    headers: { Authorization: `Bearer ${request.accessToken}`, ...(request.contentType === undefined ? {} : { "Content-Type": request.contentType }) },
    ...(request.body === undefined ? {} : { body: request.body }),
    signal: request.signal,
    cache: "no-store",
  });
}

function toBase64Url(raw: string): string {
  return Buffer.from(raw, "utf8").toString("base64url");
}

const METADATA_QUERY = `format=metadata&metadataHeaders=Message-ID&metadataHeaders=${ENTITY_REF_HEADER}`;

interface SentMetadata {
  readonly id: string;
  readonly threadId: string | null;
  readonly messageId: string | null;
  readonly entityRefId: string | null;
}

/** A sent mail's ids and headers; `null` when it cannot be read (no read scope, gone, an error). */
async function readMetadata(call: AuthorizedCall, options: GmailOptions, input: { readonly apiUrl: string; readonly id: string; readonly signal: AbortSignal }): Promise<SentMetadata | null> {
  const url = `${input.apiUrl}messages/${encodeURIComponent(input.id)}?${METADATA_QUERY}`;
  const answer = await call((accessToken) => sendRequest(options.fetch ?? fetch, { url, method: "GET", accessToken, signal: input.signal }));
  if (answer.status !== "answered" || !answer.response.ok) return null;
  const payload: unknown = await answer.response.json().catch(() => null);
  const id = readString(payload, "id");
  if (id === null) return null;
  const headers = readHeaders(readObject(payload, "payload"));
  return {
    id,
    threadId: readString(payload, "threadId"),
    messageId: stripAngles(headers.get("message-id") ?? null),
    entityRefId: headers.get(ENTITY_REF_HEADER.toLowerCase()) ?? null,
  };
}

async function readMessageId(call: AuthorizedCall, options: GmailOptions, input: { readonly apiUrl: string; readonly id: string; readonly signal: AbortSignal }): Promise<string | null> {
  // The mail is sent either way: a failed read keeps the outcome without the header.
  return (await readMetadata(call, options, input))?.messageId ?? null;
}

/** Searches the sent folder for mail to the recipient since `sentAfter` and matches the `X-Entity-Ref-ID`. */
async function findSentMail(
  call: AuthorizedCall,
  options: GmailOptions,
  input: { readonly apiUrl: string; readonly lookup: SentMailLookup; readonly signal: AbortSignal },
): Promise<FindSentOutcome> {
  const after = Math.floor(input.lookup.sentAfter.getTime() / 1000) - 60;
  const query = new URLSearchParams({ q: `in:sent to:${input.lookup.to} after:${String(after)}`, maxResults: String(GMAIL_FIND_SENT_MAX) });
  const url = `${input.apiUrl}messages?${query.toString()}`;
  const answer = await call((accessToken) => sendRequest(options.fetch ?? fetch, { url, method: "GET", accessToken, signal: input.signal }));
  if (answer.status !== "answered" || !answer.response.ok) return { status: "unknown" };
  const payload: unknown = await answer.response.json().catch(() => null);
  const listed = typeof payload === "object" && payload !== null && Array.isArray((payload as { messages?: unknown }).messages) ? (payload as { messages: unknown[] }).messages : [];
  const wanted = getEntityRefId(input.lookup.idempotencyKey);
  for (const entry of listed.slice(0, GMAIL_FIND_SENT_MAX)) {
    const id = readString(entry, "id");
    if (id === null) continue;
    const metadata = await readMetadata(call, options, { apiUrl: input.apiUrl, id, signal: input.signal });
    if (metadata === null) return { status: "unknown" };
    if (metadata.entityRefId !== wanted) continue;
    return {
      status: "found",
      id: metadata.id,
      ...(metadata.threadId === null ? {} : { threadId: metadata.threadId }),
      ...(metadata.messageId === null ? {} : { messageId: metadata.messageId }),
    };
  }
  return { status: "none" };
}

function readHeaders(payload: object | null): Map<string, string> {
  const headers = new Map<string, string>();
  const list = payload === null ? undefined : (payload as { headers?: unknown }).headers;
  if (!Array.isArray(list)) return headers;
  for (const header of list) {
    const name = readString(header, "name");
    const value = readString(header, "value");
    if (name !== null && value !== null && !headers.has(name.toLowerCase())) headers.set(name.toLowerCase(), value.trim());
  }
  return headers;
}

function stripAngles(value: string | null): string | null {
  if (value === null) return null;
  const inner = value.startsWith("<") && value.endsWith(">") ? value.slice(1, -1) : value;
  return inner === "" ? null : inner;
}

function readTokenFailure(code: string): ProviderOutcome {
  // `reconnect_required`, `not_connected` and the rest need someone to reconnect the account: every mail would fail.
  if (RETRYABLE_TOKEN_ERRORS.has(code)) return { status: "unavailable" };
  console.error(`mailing: gmail has no access token (${code})`);
  return { status: "refused" };
}

async function readOutcome(response: Response): Promise<ProviderOutcome> {
  const payload: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const id = readString(payload, "id");
    const threadId = readString(payload, "threadId");
    if (id === null) return { status: "unavailable", httpStatus: response.status };
    return threadId === null ? { status: "sent", id } : { status: "sent", id, threadId };
  }
  const httpStatus = response.status;
  const { reason, retryAt } = readError(payload);
  const now = Date.now();
  const retryAfterSeconds = readRetryAfter(response.headers.get("retry-after"), now) ?? (retryAt === null ? null : Math.max(0, Math.ceil((retryAt - now) / 1000)));
  const failure = retryAfterSeconds === null ? { httpStatus } : { httpStatus, retryAfterSeconds };
  if (httpStatus === 401) return { status: "refused", ...failure };
  if (httpStatus === 403) {
    if (reason !== null && QUOTA_REASONS.has(reason)) return { status: "quota_exceeded", ...failure };
    if (reason !== null && RATE_REASONS.has(reason)) return { status: "unavailable", ...failure };
    return { status: "refused", ...failure };
  }
  if (httpStatus === 429) {
    const isDailyLimit = retryAfterSeconds !== null && retryAfterSeconds >= GMAIL_DAILY_LIMIT_RETRY_SECONDS;
    return { status: isDailyLimit ? "quota_exceeded" : "unavailable", ...failure };
  }
  const isRetryable = httpStatus >= 500 || httpStatus === 408;
  return { status: isRetryable ? "unavailable" : "rejected", ...failure };
}

/** `Retry after 2026-12-17T08:00:00.000Z` in Gmail's sending-limit message (RFC 3339). */
const RETRY_AFTER_TEXT = /Retry after (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2}))/;

/** The first error `reason` and the retry time in the message, nothing else of Gmail's error body. */
export function readError(payload: unknown): { readonly reason: string | null; readonly retryAt: number | null } {
  const error = readObject(payload, "error");
  const errors = error === null ? undefined : (error as Record<string, unknown>).errors;
  const first: unknown = Array.isArray(errors) ? errors[0] : null;
  const reason = readString(first, "reason");
  const message = readString(error, "message");
  const match = message === null ? null : RETRY_AFTER_TEXT.exec(message);
  const retryAt = match?.[1] === undefined ? Number.NaN : Date.parse(match[1]);
  return { reason, retryAt: Number.isNaN(retryAt) ? null : retryAt };
}

function readObject(payload: unknown, key: string): object | null {
  if (typeof payload !== "object" || payload === null || !Object.hasOwn(payload, key)) return null;
  const value: unknown = (payload as Record<string, unknown>)[key];
  return typeof value === "object" && value !== null ? value : null;
}

function readString(payload: unknown, key: string): string | null {
  if (typeof payload !== "object" || payload === null || !Object.hasOwn(payload, key)) return null;
  const value: unknown = (payload as Record<string, unknown>)[key];
  return typeof value === "string" && value !== "" ? value : null;
}

