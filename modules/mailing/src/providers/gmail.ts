// The Gmail API adapter (users.messages.send, https://developers.google.com/workspace/gmail/api/guides/uploads): the
// whole MIME message is uploaded as `message/rfc822` with an OAuth access token of the sending account. The token comes
// from the app, usually a `@softure-ai/connections` OAuth connection; the callbacks are shaped like its
// `getAccessToken` and `replaceRejectedToken` results, so mailing takes no dependency on connections. Only the
// error's `reason` and a retry time in its message are read: the rest of the message can echo the address.
// Gmail replaces the `Message-ID` it is given, so the id to keep is the one it answers; a mail with an idempotency key
// also carries `X-Entity-Ref-ID` (`getEntityRefId(key)`), which Gmail keeps, to find a send whose outcome was lost.
import type { MailProvider, ProviderOutcome } from "../contract.js";
import { buildMimeMessage } from "../mime.js";
import { readRetryAfter } from "./resend.js";

export const GMAIL_SEND_ENDPOINT = "https://gmail.googleapis.com/upload/gmail/v1/users/{userId}/messages/send?uploadType=media";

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
  /** Injected in tests; default: the global `fetch`. */
  readonly fetch?: typeof fetch;
}

/** Token failures that clear up on their own: a refresh that failed for now, or another worker refreshing. */
const RETRYABLE_TOKEN_ERRORS: ReadonlySet<string> = new Set(["connections.refresh_failed", "connections.refresh_in_progress"]);

/** 403 reasons that are a request rate, not the account: retry later. */
const RATE_REASONS: ReadonlySet<string> = new Set(["rateLimitExceeded", "userRateLimitExceeded"]);

/** 403 reasons that are a spent quota of the Google Cloud project. */
const QUOTA_REASONS: ReadonlySet<string> = new Set(["dailyLimitExceeded", "quotaExceeded"]);

/** Sends through the Gmail API as the account the token belongs to. Gmail sets `From` to it or one of its aliases. */
export function gmail(options: GmailOptions): MailProvider {
  const endpoint = (options.endpoint ?? GMAIL_SEND_ENDPOINT).replace("{userId}", encodeURIComponent(options.userId ?? "me"));
  return {
    name: "gmail",
    supportsAttachments: true,
    send: async (message, { signal }) => {
      const token = await options.getAccessToken();
      if (!token.ok) return readTokenFailure(token.error);
      const raw = buildMimeMessage(message).raw;
      const fetchImpl = options.fetch ?? fetch;
      const post = (accessToken: string) => postMessage(fetchImpl, { endpoint, accessToken, raw, signal });
      const first = await post(token.value.accessToken);
      if (first.status !== 401 || options.replaceRejectedToken === undefined) return readOutcome(first);
      const replaced = await options.replaceRejectedToken(token.value.accessToken);
      if (!replaced.ok) return readTokenFailure(replaced.error);
      // The same token back means there was nothing to refresh with: the refusal stands.
      if (replaced.value.accessToken === token.value.accessToken) return readOutcome(first);
      return readOutcome(await post(replaced.value.accessToken));
    },
  };
}

function readTokenFailure(code: string): ProviderOutcome {
  // `reconnect_required`, `not_connected` and the rest need someone to reconnect the account: every mail would fail.
  if (RETRYABLE_TOKEN_ERRORS.has(code)) return { status: "unavailable" };
  console.error(`mailing: gmail has no access token (${code})`);
  return { status: "refused" };
}

interface PostInput {
  readonly endpoint: string;
  readonly accessToken: string;
  readonly raw: string;
  readonly signal: AbortSignal;
}

async function postMessage(fetchImpl: typeof fetch, { endpoint, accessToken, raw, signal }: PostInput): Promise<Response> {
  return fetchImpl(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "message/rfc822" },
    body: raw,
    signal,
    cache: "no-store",
  });
}

async function readOutcome(response: Response): Promise<ProviderOutcome> {
  const payload: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const id = readString(payload, "id");
    return id === null ? { status: "unavailable", httpStatus: response.status } : { status: "sent", id };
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
function readError(payload: unknown): { readonly reason: string | null; readonly retryAt: number | null } {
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

