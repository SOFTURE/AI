// The Gmail adapter: sends, finds and reads messages through the Gmail API v1 with the app's Google connection of
// `@softure-ai/connections` (bearer token, one refresh on a 401). Replies are read from the history of the INBOX label
// (messages added), which Gmail keeps for about a week; an older point answers `outbound.cursor_expired`.
import { err, ok, toQueryString, type Err, type FetchFunction, type HttpJsonFailure, type Ok } from "@softure-ai/core";
import { requestWithConnection, type ConnectionRequestFailure } from "@softure-ai/connections/server";
import { z } from "zod";
import type { InboundMessage, MailboxChanges, MailboxFailure, MailboxProvider, MailboxSent, OutboundContext, SentMessageLookup } from "../contract.js";
import { parseMailbox, REFERENCE_HEADER, toBase64Url } from "../mime.js";

export const GMAIL_API_URL = "https://gmail.googleapis.com/gmail/v1/users/me/";
/** The most history pages one read follows (500 records each). */
export const GMAIL_HISTORY_MAX_PAGES = 20;
/** The most sent messages `findSentMessage` inspects for one lookup. */
export const GMAIL_FIND_MAX_CANDIDATES = 10;
/** The scopes the Google connection needs: send, and read the mailbox for replies and for `findSentMessage`. */
export const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"] as const;

export interface GmailMailboxOptions {
  /** The provider id of the Google connection in `connections({ providers })`. */
  readonly provider: string;
  /** One of the provider's accounts; `default` when omitted. */
  readonly accountId?: string;
  /** For a connection that belongs to a user (`owner: "user"`): that user's id. */
  readonly ownerId?: string;
  /** Defaults to the global `fetch`; tests pass a fake. */
  readonly fetch?: FetchFunction;
  /** Milliseconds one call may take. Default 15 000. */
  readonly timeoutMs?: number;
  /** Defaults to `GMAIL_API_URL`. */
  readonly baseUrl?: string;
}

interface WirePart {
  readonly mimeType: string;
  readonly headers: readonly { readonly name: string; readonly value: string }[];
  readonly body: { readonly data: string | null };
  readonly parts: readonly WirePart[];
}

const WirePartSchema: z.ZodType<WirePart> = z.lazy(() =>
  z.object({
    mimeType: z.string().default(""),
    headers: z.array(z.object({ name: z.string(), value: z.string() })).default([]),
    body: z
      .object({ data: z.string().nullish() })
      .default({})
      .transform((body) => ({ data: body.data ?? null })),
    parts: z.array(WirePartSchema).default([]),
  }),
);

const WireMessageSchema = z.object({ id: z.string(), threadId: z.string(), internalDate: z.string().regex(/^\d+$/), payload: WirePartSchema });
const WireSentSchema = z.object({ id: z.string(), threadId: z.string() });
const WireListSchema = z.object({ messages: z.array(WireSentSchema).default([]) });
const WireMetadataSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  payload: z.object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).default([]) }).default({ headers: [] }),
});
const WireProfileSchema = z.object({ historyId: z.string() });
const WireHistoryPageSchema = z.object({
  historyId: z.string(),
  nextPageToken: z.string().nullish(),
  history: z.array(z.object({ messagesAdded: z.array(z.object({ message: z.object({ id: z.string() }) })).default([]) })).default([]),
});

type CallFailure = HttpJsonFailure | ConnectionRequestFailure;

/** A failed call as the module reads it: the message's fault, the mailbox's, or a wait. */
export function toMailboxFailure(failure: CallFailure): MailboxFailure {
  const httpStatus = "status" in failure && typeof failure.status === "number" ? { httpStatus: failure.status } : {};
  const retryAfter = "retryAfterSeconds" in failure && typeof failure.retryAfterSeconds === "number" ? { retryAfterSeconds: failure.retryAfterSeconds } : {};
  switch (failure.error) {
    case "core.http_rate_limited":
    case "core.http_unavailable":
    case "core.http_unreachable":
    case "connections.refresh_failed":
      return { ok: false, error: "outbound.unavailable", ...httpStatus, ...retryAfter };
    case "core.http_unexpected_answer": {
      // A 4xx the API answers for the request itself (400 malformed, 404 unknown thread) is the message's fault; a body
      // that does not parse is not.
      const status = httpStatus.httpStatus;
      const isRequestRefused = status !== undefined && status >= 400 && status < 500;
      return { ok: false, error: isRequestRefused ? "outbound.rejected" : "outbound.unavailable", ...httpStatus };
    }
    case "core.http_refused":
      // 401 after the connection's one refresh, 403 (a refused scope or account), or a redirect.
      return { ok: false, error: "outbound.mailbox_refused", ...httpStatus };
    case "core.http_conflict":
      return { ok: false, error: "outbound.rejected", ...httpStatus };
    default:
      // Every other code is the connection's: missing, revoked, misconfigured.
      return { ok: false, error: "outbound.mailbox_refused", ...httpStatus };
  }
}

function isNotFound(failure: CallFailure): boolean {
  return "status" in failure && failure.status === 404;
}

function decodeBase64Url(data: string, charset: string): string {
  const bytes = Buffer.from(data, "base64url");
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function getPartHeader(part: WirePart, name: string): string | null {
  return part.headers.find((header) => header.name.toLowerCase() === name)?.value ?? null;
}

function getCharset(part: WirePart): string {
  return /charset="?([^";\s]+)"?/i.exec(getPartHeader(part, "content-type") ?? "")?.[1] ?? "utf-8";
}

function findPart(part: WirePart, mimeType: string): WirePart | null {
  if (part.mimeType.toLowerCase() === mimeType && part.body.data !== null) return part;
  for (const child of part.parts) {
    const found = findPart(child, mimeType);
    if (found !== null) return found;
  }
  return null;
}

const SKIPPED_ELEMENTS = new Set(["script", "style"]);
const LINE_BREAKS = new Set(["br", "/p", "/div", "/li", "/tr", "/h1", "/h2", "/h3", "/h4", "/h5", "/h6"]);
const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };

/** `p` for `<p class="x">`, `/p` for `</p>`, `br` for `<br/>`. */
function getTagName(tag: string): string {
  const name = tag.trimStart().toLowerCase();
  let end = name.startsWith("/") ? 1 : 0;
  while (end < name.length && /[a-z0-9]/.test(name.charAt(end))) end += 1;
  return name.slice(0, end);
}

/**
 * HTML as plain text: block ends as new lines, tags and script or style content removed, the common entities decoded
 * in one pass. A linear scan instead of regular expressions, because the HTML comes from a received message. The
 * result is plain text for reading and classification, never rendered as HTML.
 */
export function htmlToText(html: string): string {
  const lower = html.toLowerCase();
  let text = "";
  let position = 0;
  while (position < html.length) {
    const open = html.indexOf("<", position);
    if (open === -1) {
      text += html.slice(position);
      break;
    }
    text += html.slice(position, open);
    const close = html.indexOf(">", open + 1);
    if (close === -1) break;
    const name = getTagName(html.slice(open + 1, close));
    position = close + 1;
    if (LINE_BREAKS.has(name)) text += "\n";
    if (SKIPPED_ELEMENTS.has(name)) {
      const end = lower.indexOf(`</${name}`, position);
      const endClose = end === -1 ? -1 : html.indexOf(">", end);
      position = endClose === -1 ? html.length : endClose + 1;
    }
  }
  return text
    .replace(/&(?:nbsp|lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The readable text of a message's MIME tree: its plain part, else its HTML part as text. */
function readText(payload: WirePart): string {
  const plain = findPart(payload, "text/plain");
  if (plain?.body.data) return decodeBase64Url(plain.body.data, getCharset(plain));
  const html = findPart(payload, "text/html");
  return html?.body.data ? htmlToText(decodeBase64Url(html.body.data, getCharset(html))) : "";
}

function readHeaders(payload: WirePart): Record<string, string[]> {
  const headers: Record<string, string[]> = {};
  for (const header of payload.headers) {
    const name = header.name.toLowerCase();
    headers[name] = [...(headers[name] ?? []), header.value];
  }
  return headers;
}

/** A Gmail message as the module reads it. */
export function toInboundMessage(wire: z.output<typeof WireMessageSchema>): InboundMessage {
  const headers = readHeaders(wire.payload);
  const from = headers.from?.[0];
  return {
    id: wire.id,
    threadId: wire.threadId,
    receivedAt: new Date(Number(wire.internalDate)),
    headers,
    fromAddress: from === undefined ? null : (parseMailbox(from)?.address.toLowerCase() ?? null),
    subject: headers.subject?.[0] ?? "",
    text: readText(wire.payload),
    contentType: headers["content-type"]?.[0] ?? wire.payload.mimeType,
  };
}

const METADATA_QUERY = ["format=metadata", "metadataHeaders=Message-ID", `metadataHeaders=${REFERENCE_HEADER}`].join("&");

function getMetadataHeader(wire: z.output<typeof WireMetadataSchema>, name: string): string | null {
  return wire.payload.headers.find((header) => header.name.toLowerCase() === name.toLowerCase())?.value.trim() ?? null;
}

/** The Gmail search for the module's sent messages to one recipient since a moment (a minute earlier, for clock skew). */
export function toSentSearch(lookup: SentMessageLookup): string {
  const after = Math.floor(lookup.sentAfter.getTime() / 1000) - 60;
  return `in:sent to:${lookup.to} after:${String(after)}`;
}

/** A mailbox on Gmail through the app's Google connection. The connection needs `GMAIL_SCOPES`. */
export function gmailMailbox(options: GmailMailboxOptions): MailboxProvider {
  const baseUrl = options.baseUrl ?? GMAIL_API_URL;
  const account = { provider: options.provider, ...(options.accountId === undefined ? {} : { accountId: options.accountId }), ...(options.ownerId === undefined ? {} : { ownerId: options.ownerId }) };
  const common = { timeoutMs: options.timeoutMs ?? 15_000, ...(options.fetch === undefined ? {} : { fetch: options.fetch }) };

  function read<S extends z.ZodType>(ctx: OutboundContext, path: string, schema: S) {
    return requestWithConnection(ctx, account, { url: `${baseUrl}${path}`, schema, ...common });
  }

  return {
    kind: "gmail",
    async send(ctx, input): Promise<Ok<MailboxSent> | MailboxFailure> {
      const body = input.threadId === undefined ? { raw: toBase64Url(input.raw) } : { raw: toBase64Url(input.raw), threadId: input.threadId };
      const answer = await requestWithConnection(ctx, account, { url: `${baseUrl}messages/send`, method: "POST", body, schema: WireSentSchema, ...common });
      if (!answer.ok) return toMailboxFailure(answer);
      if (answer.value === undefined) return { ok: false, error: "outbound.unavailable" };
      // Gmail replaces the Message-ID the module wrote. The message is sent either way, so a failed read keeps the
      // module's id (follow-ups then thread by Gmail's thread id alone) instead of failing the send.
      const metadata = await read(ctx, `messages/${encodeURIComponent(answer.value.id)}?${METADATA_QUERY}`, WireMetadataSchema);
      const messageId = metadata.ok ? getMetadataHeader(metadata.value, "Message-ID") : null;
      return ok({ id: answer.value.id, threadId: answer.value.threadId, ...(messageId === null ? {} : { messageId }) });
    },
    async findSentMessage(ctx, lookup) {
      const query = toQueryString({ q: toSentSearch(lookup), maxResults: GMAIL_FIND_MAX_CANDIDATES });
      const answer = await read(ctx, `messages?${query}`, WireListSchema);
      if (!answer.ok) return toMailboxFailure(answer);
      for (const candidate of answer.value.messages) {
        const metadata = await read(ctx, `messages/${encodeURIComponent(candidate.id)}?${METADATA_QUERY}`, WireMetadataSchema);
        if (!metadata.ok) {
          if (isNotFound(metadata)) continue;
          return toMailboxFailure(metadata);
        }
        const messageId = getMetadataHeader(metadata.value, "Message-ID");
        if (messageId !== lookup.messageId && getMetadataHeader(metadata.value, REFERENCE_HEADER) !== lookup.messageId) continue;
        return ok({ id: candidate.id, threadId: candidate.threadId, ...(messageId === null ? {} : { messageId }) });
      }
      return ok(null);
    },
    async getCursor(ctx) {
      const answer = await read(ctx, "profile", WireProfileSchema);
      return answer.ok ? ok(answer.value.historyId) : toMailboxFailure(answer);
    },
    async listChanges(ctx, cursor): Promise<Ok<MailboxChanges> | MailboxFailure | Err<"outbound.cursor_expired">> {
      const ids = new Set<string>();
      let pageToken: string | undefined;
      for (let page = 0; page < GMAIL_HISTORY_MAX_PAGES; page += 1) {
        const query = toQueryString({ startHistoryId: cursor, historyTypes: "messageAdded", labelId: "INBOX", maxResults: 500, pageToken });
        const answer = await read(ctx, `history?${query}`, WireHistoryPageSchema);
        if (!answer.ok) return isNotFound(answer) ? err("outbound.cursor_expired") : toMailboxFailure(answer);
        for (const record of answer.value.history) for (const added of record.messagesAdded) ids.add(added.message.id);
        if (!answer.value.nextPageToken) return ok({ messageIds: [...ids], cursor: answer.value.historyId });
        pageToken = answer.value.nextPageToken;
      }
      // More than the pages one read follows: read from now on next time, as after an expired point.
      return err("outbound.cursor_expired");
    },
    async getMessage(ctx, id) {
      const answer = await read(ctx, `messages/${encodeURIComponent(id)}?format=full`, WireMessageSchema);
      if (!answer.ok) return isNotFound(answer) ? ok(null) : toMailboxFailure(answer);
      return ok(toInboundMessage(answer.value));
    },
  };
}
