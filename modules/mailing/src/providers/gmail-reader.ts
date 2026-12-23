// Reads a Gmail mailbox for replies (users.history.list, users.messages.get): the history of its labels (INBOX by
// default, or several, such as INBOX and SPAM), which Gmail keeps for about a week, and the messages it added; after
// an expired history point, the labels' messages received since a time (users.messages.list). The token callbacks are the sender's
// (`gmail()`), and the token needs `gmail.readonly`. Everything read is the sender's text: zod narrows the answer, the
// text is decoded by its charset, and HTML becomes plain text in a linear scan.
import { z } from "zod";
import { isSingleAddress } from "../address.js";
import type { ChangesOutcome, CursorOutcome, InboundMessage, MailboxReader, MessageOutcome, ReadFailure, ReceivedSinceOutcome } from "../contract.js";
import { parseMailbox } from "../mime.js";
import { htmlToText } from "../replies.js";
import { readRetryAfter } from "./resend.js";
import { createAuthorizedCall, GMAIL_API_URL, RATE_REASONS, readError, sendRequest, type AuthorizedCall, type GmailTokenOptions } from "./gmail.js";

/** The most history pages one `listChanges` follows (500 records each); the next read goes on from where it stopped. */
export const GMAIL_HISTORY_MAX_PAGES = 20;

export interface GmailReaderOptions extends GmailTokenOptions {
  /** The mailbox to read. Default `me`, the token's own account. */
  readonly userId?: string;
  /**
   * The labels whose added messages are read, e.g. `["INBOX", "SPAM"]` so a reply filed as spam is seen. Default
   * `["INBOX"]`. Gmail keeps one history point per mailbox, so one cursor serves them all.
   */
  readonly labelIds?: readonly string[];
  /** @deprecated Use `labelIds`. One label whose added messages are read. */
  readonly labelId?: string;
  /** Default: `GMAIL_API_URL`; `{userId}` is replaced. For a test server. */
  readonly apiUrl?: string;
  /** Injected in tests; default: the global `fetch`. */
  readonly fetch?: typeof fetch;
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

const WireMessageSchema = z.object({ id: z.string(), threadId: z.string(), internalDate: z.string().regex(/^\d{1,16}$/), payload: WirePartSchema });
const WireProfileSchema = z.object({ historyId: z.string().min(1) });
const WireHistoryPageSchema = z.object({
  historyId: z.string().min(1),
  nextPageToken: z.string().nullish(),
  history: z
    .array(
      z.object({
        id: z.string().min(1),
        messagesAdded: z.array(z.object({ message: z.object({ id: z.string(), labelIds: z.array(z.string()).nullish() }) })).default([]),
      }),
    )
    .default([]),
});

const WireMessageListSchema = z.object({
  messages: z.array(z.object({ id: z.string().min(1) })).default([]),
  nextPageToken: z.string().nullish(),
});

/** A Gmail mailbox's replies, read with the account's token. */
export function gmailReader(options: GmailReaderOptions): MailboxReader {
  const apiUrl = (options.apiUrl ?? GMAIL_API_URL).replace("{userId}", encodeURIComponent(options.userId ?? "me"));
  const labelIds = resolveLabelIds(options);
  // Gmail's history takes one `labelId`: one label is filtered there; several are read from the whole mailbox's
  // history and kept by the message's own labels, with the same single cursor.
  const serverLabelId = labelIds.length === 1 ? (labelIds[0] ?? null) : null;
  const wanted = new Set(labelIds);
  const call = createAuthorizedCall(options);
  const fetchImpl = options.fetch ?? fetch;

  function read<S extends z.ZodType>(url: string, schema: S, signal: AbortSignal): Promise<ReadAnswer<z.output<S>>> {
    return readJson(call, { fetchImpl, url, schema, signal });
  }

  async function listLabelSince(label: string, since: Date, signal: AbortSignal): Promise<ReceivedSinceOutcome> {
    // Gmail lists newest first; `after:` takes whole seconds, rounded down so nothing at the boundary is missed.
    const ids = new Set<string>();
    let pageToken: string | null = null;
    for (let page = 0; page < GMAIL_HISTORY_MAX_PAGES; page += 1) {
      const query = new URLSearchParams({ q: `after:${String(Math.floor(since.getTime() / 1000))}`, labelIds: label, maxResults: "500" });
      // The message list leaves spam and trash out unless asked.
      if (SPAM_TRASH_LABELS.has(label)) query.set("includeSpamTrash", "true");
      if (pageToken !== null) query.set("pageToken", pageToken);
      const answer = await read(`${apiUrl}messages?${query.toString()}`, WireMessageListSchema, signal);
      if (answer.status !== "ok") return toFailure(answer);
      for (const message of answer.value.messages) ids.add(message.id);
      if (!answer.value.nextPageToken) return { status: "ok", messageIds: [...ids].reverse(), hasMore: false };
      pageToken = answer.value.nextPageToken;
    }
    // The page limit: the newest messages were listed, older ones since `since` were not.
    return { status: "ok", messageIds: [...ids].reverse(), hasMore: true };
  }

  return {
    name: "gmail",
    async getCursor({ signal }): Promise<CursorOutcome> {
      const answer = await read(`${apiUrl}profile`, WireProfileSchema, signal);
      return answer.status === "ok" ? { status: "ok", cursor: answer.value.historyId } : toFailure(answer);
    },
    async listChanges(cursor, { signal }): Promise<ChangesOutcome> {
      const ids = new Set<string>();
      let pageToken: string | null = null;
      let lastRecordId: string | null = null;
      for (let page = 0; page < GMAIL_HISTORY_MAX_PAGES; page += 1) {
        const query = new URLSearchParams({ startHistoryId: cursor, historyTypes: "messageAdded" });
        if (serverLabelId !== null) query.set("labelId", serverLabelId);
        query.set("maxResults", "500");
        if (pageToken !== null) query.set("pageToken", pageToken);
        const answer = await read(`${apiUrl}history?${query.toString()}`, WireHistoryPageSchema, signal);
        // Gmail answers 404 for a history point it no longer keeps.
        if (answer.status === "not_found") return { status: "cursor_expired" };
        if (answer.status !== "ok") return toFailure(answer);
        for (const record of answer.value.history) {
          lastRecordId = record.id;
          for (const added of record.messagesAdded) {
            if (serverLabelId === null && !hasWantedLabel(added.message.labelIds, wanted)) continue;
            ids.add(added.message.id);
          }
        }
        if (!answer.value.nextPageToken) return { status: "ok", messageIds: [...ids], cursor: answer.value.historyId, hasMore: false };
        pageToken = answer.value.nextPageToken;
      }
      // The page limit: the next read starts after the last record read here, so nothing is skipped.
      return { status: "ok", messageIds: [...ids], cursor: lastRecordId ?? cursor, hasMore: true };
    },
    async listReceivedSince(since, { signal }): Promise<ReceivedSinceOutcome> {
      // One list per label (several `labelIds` in one list would mean all of them at once), merged by id, oldest first.
      const ids = new Set<string>();
      let hasMore = false;
      for (const label of labelIds) {
        const listed = await listLabelSince(label, since, signal);
        if (listed.status !== "ok") return listed;
        for (const id of listed.messageIds) ids.add(id);
        hasMore ||= listed.hasMore;
      }
      return { status: "ok", messageIds: [...ids], hasMore };
    },
    async getMessage(id, { signal }): Promise<MessageOutcome> {
      const answer = await read(`${apiUrl}messages/${encodeURIComponent(id)}?format=full`, WireMessageSchema, signal);
      if (answer.status === "not_found") return { status: "gone" };
      if (answer.status !== "ok") return toFailure(answer);
      return { status: "ok", message: toInboundMessage(answer.value) };
    },
  };
}

const SPAM_TRASH_LABELS: ReadonlySet<string> = new Set(["SPAM", "TRASH"]);

/** The labels to read: `labelIds`, else the deprecated `labelId`, else the inbox. Both, or an empty label, is the app's bug. */
function resolveLabelIds(options: GmailReaderOptions): readonly string[] {
  if (options.labelId !== undefined && options.labelIds !== undefined) throw new Error("gmailReader: give labelId and labelIds, not both; labelIds replaces labelId");
  const labelIds = options.labelIds ?? (options.labelId === undefined ? ["INBOX"] : [options.labelId]);
  if (labelIds.length === 0 || labelIds.some((label) => label.trim() === "")) {
    throw new Error(`gmailReader: labelIds must name at least one label and no empty one (got ${JSON.stringify(labelIds)})`);
  }
  return [...new Set(labelIds)];
}

/** Whether an added message carries one of the read labels; a record without labels is kept rather than risk a lost reply. */
function hasWantedLabel(labelIds: readonly string[] | null | undefined, wanted: ReadonlySet<string>): boolean {
  if (labelIds === null || labelIds === undefined) return true;
  return labelIds.some((label) => wanted.has(label));
}

type ReadAnswer<T> = { readonly status: "ok"; readonly value: T } | { readonly status: "not_found" } | ReadFailure;

function toFailure(answer: { readonly status: "not_found" } | ReadFailure): ReadFailure {
  // A 404 outside a history read or a message read is the request's own fault: retry later rather than stop.
  return answer.status === "not_found" ? { status: "unavailable", httpStatus: 404 } : answer;
}

async function readJson<S extends z.ZodType>(
  call: AuthorizedCall,
  input: { readonly fetchImpl: typeof fetch; readonly url: string; readonly schema: S; readonly signal: AbortSignal },
): Promise<ReadAnswer<z.output<S>>> {
  const answer = await call((accessToken) => sendRequest(input.fetchImpl, { url: input.url, method: "GET", accessToken, signal: input.signal }));
  if (answer.status === "token_failure") return { status: answer.outcome.status === "unavailable" ? "unavailable" : "refused" };
  const response = answer.response;
  const payload: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const parsed = input.schema.safeParse(payload);
    return parsed.success ? { status: "ok", value: parsed.data } : { status: "unavailable", httpStatus: response.status };
  }
  if (response.status === 404) return { status: "not_found" };
  return readFailure(response, payload);
}

function readFailure(response: Response, payload: unknown): ReadFailure {
  const httpStatus = response.status;
  const { reason, retryAt } = readError(payload);
  const now = Date.now();
  const retryAfterSeconds = readRetryAfter(response.headers.get("retry-after"), now) ?? (retryAt === null ? null : Math.max(0, Math.ceil((retryAt - now) / 1000)));
  const details = retryAfterSeconds === null ? { httpStatus } : { httpStatus, retryAfterSeconds };
  const isRate = httpStatus === 403 && reason !== null && RATE_REASONS.has(reason);
  // 401 after the one replaced token, or 403 for a missing scope or a suspended account: the account needs fixing.
  if ((httpStatus === 401 || httpStatus === 403) && !isRate) return { status: "refused", ...details };
  return { status: "unavailable", ...details };
}

function decodeBase64Url(data: string, charset: string): string {
  const bytes = Buffer.from(data, "base64url");
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    // An unknown charset label: read it as UTF-8 rather than lose the message.
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function getPartHeader(part: WirePart, name: string): string | null {
  return part.headers.find((header) => header.name.toLowerCase() === name)?.value ?? null;
}

/** The `charset` parameter of a part's `Content-Type`, read by index (the header is the sender's). */
function getCharset(part: WirePart): string {
  const contentType = (getPartHeader(part, "content-type") ?? "").toLowerCase();
  const start = contentType.indexOf("charset=");
  if (start === -1) return "utf-8";
  const value = contentType.slice(start + "charset=".length).replaceAll('"', "");
  const end = value.search(/[;\s]/);
  const charset = (end === -1 ? value : value.slice(0, end)).trim();
  return charset === "" ? "utf-8" : charset;
}

function findPart(part: WirePart, mimeType: string): WirePart | null {
  if (part.mimeType.toLowerCase() === mimeType && part.body.data !== null) return part;
  for (const child of part.parts) {
    const found = findPart(child, mimeType);
    if (found !== null) return found;
  }
  return null;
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

/** The sender's bare address, lowercase; `null` when the header is not one address. */
function readFromAddress(from: string | undefined): string | null {
  if (from === undefined) return null;
  const address = parseMailbox(from).address.toLowerCase();
  return isSingleAddress(address) ? address : null;
}

/** A Gmail message as mailing reads it. */
export function toInboundMessage(wire: z.output<typeof WireMessageSchema>): InboundMessage {
  const headers = readHeaders(wire.payload);
  return {
    id: wire.id,
    threadId: wire.threadId,
    receivedAt: new Date(Number(wire.internalDate)),
    headers,
    fromAddress: readFromAddress(headers.from?.[0]),
    subject: headers.subject?.[0] ?? "",
    text: readText(wire.payload),
    contentType: headers["content-type"]?.[0] ?? wire.payload.mimeType,
  };
}
