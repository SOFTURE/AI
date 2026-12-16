// RFC 5322 messages for a mailbox API that takes the raw message (Gmail's `raw`): headers with non-ASCII text encoded
// as RFC 2047 words, a UTF-8 body in base64, plain text alone or with an HTML alternative, and the threading headers.
import { randomUUID } from "node:crypto";

const CRLF = "\r\n";
const LINE_LENGTH = 76;
/** Bytes of UTF-8 one encoded word carries, so `=?UTF-8?B?...?=` stays within 75 characters. */
const WORD_BYTES = 45;

/** A mailbox split into its display name and address. */
export interface ParsedMailbox {
  readonly name: string | null;
  readonly address: string;
}

const NAMED = /^\s*"?([^"<]*?)"?\s*<([^<>\s]+@[^<>\s]+)>\s*$/;
const BARE = /^\s*<?([^<>\s]+@[^<>\s]+)>?\s*$/;

/** `Name <a@b>`, `"Name" <a@b>`, `<a@b>` or `a@b`; `null` when it is none of these. */
export function parseMailbox(value: string): ParsedMailbox | null {
  const named = NAMED.exec(value);
  if (named) return { name: named[1]?.trim() || null, address: named[2] ?? "" };
  const bare = BARE.exec(value);
  return bare ? { name: null, address: bare[1] ?? "" } : null;
}

function isAscii(text: string): boolean {
  return /^[\x20-\x7e]*$/.test(text);
}

/** Splits UTF-8 into chunks of at most `size` bytes without cutting a character. */
function chunkUtf8(text: string, size: number): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const character of text) {
    if (Buffer.byteLength(current + character, "utf8") > size) {
      chunks.push(current);
      current = "";
    }
    current += character;
  }
  if (current !== "") chunks.push(current);
  return chunks;
}

/** Header text as is when it is printable ASCII, else as RFC 2047 encoded words folded one per line. */
export function encodeHeaderText(text: string): string {
  if (isAscii(text)) return text;
  return chunkUtf8(text, WORD_BYTES)
    .map((chunk) => `=?UTF-8?B?${Buffer.from(chunk, "utf8").toString("base64")}?=`)
    .join(`${CRLF} `);
}

/** A mailbox for a header: the name quoted when it needs it, or encoded when it is not ASCII. */
export function formatMailbox(mailbox: ParsedMailbox): string {
  if (mailbox.name === null) return mailbox.address;
  const name = isAscii(mailbox.name) ? `"${mailbox.name.replace(/(["\\])/g, "\\$1")}"` : encodeHeaderText(mailbox.name);
  return `${name} <${mailbox.address}>`;
}

function encodeBody(text: string): string {
  const encoded = Buffer.from(text.replace(/\r?\n/g, CRLF), "utf8").toString("base64");
  const lines: string[] = [];
  for (let start = 0; start < encoded.length; start += LINE_LENGTH) lines.push(encoded.slice(start, start + LINE_LENGTH));
  return lines.join(CRLF);
}

function renderPart(contentType: string, body: string): string {
  return [`Content-Type: ${contentType}; charset=UTF-8`, "Content-Transfer-Encoding: base64", "", encodeBody(body)].join(CRLF);
}

/** A new `Message-ID` on the sender's domain: `<uuid@domain>`. */
export function createMessageId(fromAddress: string): string {
  const domain = fromAddress.split("@").at(-1) ?? "localhost";
  return `<${randomUUID()}@${domain}>`;
}

export interface RawMessageInput {
  readonly from: ParsedMailbox;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string | null;
  /** The `Message-ID`, angle brackets included. */
  readonly messageId: string;
  readonly date: Date;
  /** The `Message-ID` this message answers (a follow-up's previous message). */
  readonly inReplyTo?: string | null;
  /** The thread's earlier `Message-ID`s, oldest first. */
  readonly references?: readonly string[];
  /** A boundary for the alternative parts; default a random one. */
  readonly boundary?: string;
}

/**
 * A header that repeats the module's `Message-ID`. Gmail replaces `Message-ID` on send but keeps this one, so a lost
 * send can still be found in the mailbox.
 */
export const REFERENCE_HEADER = "X-Entity-Ref-ID";

/** The whole message, CRLF line ends, ready for a mailbox API that takes it raw. */
export function buildRawMessage(input: RawMessageInput): string {
  const headers = [
    `From: ${formatMailbox(input.from)}`,
    `To: ${input.to}`,
    `Subject: ${encodeHeaderText(input.subject)}`,
    `Date: ${input.date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: ${input.messageId}`,
    `${REFERENCE_HEADER}: ${input.messageId}`,
    ...(input.inReplyTo ? [`In-Reply-To: ${input.inReplyTo}`] : []),
    ...(input.references && input.references.length > 0 ? [`References: ${input.references.join(" ")}`] : []),
    "MIME-Version: 1.0",
  ];
  if (input.html === undefined || input.html === null) {
    return [...headers, renderPart("text/plain", input.text)].join(CRLF) + CRLF;
  }
  const boundary = input.boundary ?? `=_${randomUUID().replaceAll("-", "")}`;
  return (
    [
      ...headers,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      renderPart("text/plain", input.text),
      `--${boundary}`,
      renderPart("text/html", input.html),
      `--${boundary}--`,
    ].join(CRLF) + CRLF
  );
}

/** Base64url without padding, as Gmail's `raw` field takes a message. */
export function toBase64Url(raw: string): string {
  return Buffer.from(raw, "utf8").toString("base64url");
}
