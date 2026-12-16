// The RFC 5322 / MIME form of a provider message, for providers that take a whole message (`smtp()`, `gmail()`).
// Every line ends in CRLF and stays ASCII except an address with a non-ASCII local part: bodies are quoted-printable,
// attachments base64, and non-ASCII header text RFC 2047 encoded words. A `Message-ID` and an `X-Entity-Ref-ID` derived
// from the idempotency key make a retried mail recognisable (the second survives Gmail, which replaces the first); the
// delivery ledger is what keeps it from going out twice.
import { createHash, randomBytes } from "node:crypto";
import type { MailAttachment, ProviderMessage } from "./contract.js";

export interface MimeMessage {
  /** The whole message, header and body, lines ending in CRLF. */
  readonly raw: string;
  /** The `Message-ID` without the angle brackets, e.g. `3f2a…@mail.example.com`. */
  readonly messageId: string;
  /** The sender's address, for SMTP's `MAIL FROM`. */
  readonly envelopeFrom: string;
  /** The `X-Entity-Ref-ID` header's value (`getEntityRefId(idempotencyKey)`), `null` for a mail without a key. */
  readonly entityRefId: string | null;
}

/** The header that names a mail by its idempotency key and survives providers that replace `Message-ID` (Gmail). */
export const ENTITY_REF_HEADER = "X-Entity-Ref-ID";

/**
 * The value `buildMimeMessage` writes to `X-Entity-Ref-ID` for an idempotency key: the first 32 hex characters of its
 * SHA-256, the same as the local part of the derived `Message-ID`. The Gmail API replaces `Message-ID` on send, so a
 * sender that lost the outcome finds the mail in the sent folder by this header (`rfc822msgid:` does not find it).
 */
export function getEntityRefId(idempotencyKey: string): string {
  return createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 32);
}

export interface BuildMimeOptions {
  /** The `Date` header's time. Default: now. */
  readonly now?: Date;
}

const CRLF = "\r\n";
/** Where a header line folds or a quoted-printable line breaks (RFC 5322 §2.1.1 recommends 78). */
const LINE_WIDTH = 76;
/** The longest encoded word, `=?UTF-8?B?…?=` (RFC 2047 §2). */
const ENCODED_WORD_BYTES = 45;
/** RFC 5322 specials: a display name holding one is quoted. */
const SPECIALS = /[()<>@,;:\\".[\]]/;
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

/** Builds the message `ProviderMessage` describes. */
export function buildMimeMessage(message: ProviderMessage, options: BuildMimeOptions = {}): MimeMessage {
  const from = parseMailbox(message.from);
  const domain = from.address.slice(from.address.lastIndexOf("@") + 1);
  const ownHeaders = findHeader(message.headers, "message-id");
  const messageId = ownHeaders === null ? createMessageId(message.idempotencyKey, domain) : stripAngles(ownHeaders);
  const date = findHeader(message.headers, "date") ?? formatDate(options.now ?? new Date());
  const ownEntityRef = findHeader(message.headers, ENTITY_REF_HEADER.toLowerCase());
  const entityRefId = ownEntityRef ?? (message.idempotencyKey === null ? null : getEntityRefId(message.idempotencyKey));

  const headers: string[] = [
    formatHeader("From", formatMailbox(from)),
    formatHeader("To", message.to),
    ...(message.replyTo === null ? [] : [formatHeader("Reply-To", formatMailbox(parseMailbox(message.replyTo)))]),
    formatHeader("Subject", encodeText(message.subject)),
    formatHeader("Date", date),
    formatHeader("Message-ID", `<${messageId}>`),
    ...(entityRefId === null || ownEntityRef !== null ? [] : [formatHeader(ENTITY_REF_HEADER, entityRefId)]),
    "MIME-Version: 1.0",
    ...Object.entries(message.headers)
      .filter(([name]) => !["message-id", "date"].includes(name.toLowerCase()))
      .map(([name, value]) => formatHeader(name, PRINTABLE_ASCII.test(value) ? value : encodeText(value))),
  ];
  const body = buildBody(message);
  return { raw: [...headers, ...body].join(CRLF) + CRLF, messageId, envelopeFrom: from.address, entityRefId };
}

interface Mailbox {
  readonly name: string | null;
  readonly address: string;
}

/** `Name <address>` or a bare address. Index arithmetic, as in `getSenderDomain`: the value may be long. */
export function parseMailbox(value: string): Mailbox {
  const open = value.lastIndexOf("<");
  const close = value.lastIndexOf(">");
  if (open === -1 || close < open) return { name: null, address: value.trim() };
  const name = value.slice(0, open).trim();
  return { name: name === "" ? null : name, address: value.slice(open + 1, close).trim() };
}

function formatMailbox({ name, address }: Mailbox): string {
  if (name === null) return address;
  if (!PRINTABLE_ASCII.test(name)) return `${encodeText(name)} <${address}>`;
  // The options refuse quotes in a display name, so wrapping it in quotes needs no escaping.
  return SPECIALS.test(name) ? `"${name}" <${address}>` : `${name} <${address}>`;
}

function findHeader(headers: Readonly<Record<string, string>>, name: string): string | null {
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return entry === undefined ? null : entry[1];
}

function stripAngles(value: string): string {
  return value.trim().replace(/^<|>$/g, "");
}

/** Hex of the key's SHA-256 when there is a key (the same key, the same id), else random bytes. */
function createMessageId(idempotencyKey: string | null, domain: string): string {
  const local = idempotencyKey === null ? randomBytes(16).toString("hex") : getEntityRefId(idempotencyKey);
  return `${local}@${domain}`;
}

/** RFC 5322 date in UTC: `Wed, 16 Dec 2026 12:00:00 +0000`. */
export function formatDate(date: Date): string {
  return date.toUTCString().replace(/GMT$/, "+0000");
}

/**
 * `Name: value`, folded at spaces so lines stay within `LINE_WIDTH`. A word longer than a line stays whole on a line of
 * its own: the hard limit is 998 characters, and `encodeText` splits text whose words are too long into encoded words.
 */
function formatHeader(name: string, value: string): string {
  const words = value.split(" ");
  const lines: string[] = [];
  let line = `${name}:`;
  for (const word of words) {
    // Folding right after the colon is valid too (RFC 5322 §3.2.2), so a long first word moves to its own line.
    if (line.length + 1 + word.length > LINE_WIDTH) {
      lines.push(line);
      line = "";
    }
    line += ` ${word}`;
  }
  lines.push(line);
  return lines.join(CRLF);
}

/**
 * Header text as it is when it is printable ASCII and no word is too long for a line, else RFC 2047 `B` encoded words,
 * each at most 75 characters and never splitting a character, separated by spaces for `formatHeader` to fold at.
 */
export function encodeText(text: string): string {
  const longestWord = Math.max(...text.split(" ").map((word) => word.length));
  if (PRINTABLE_ASCII.test(text) && longestWord <= LINE_WIDTH - 10) return text;
  const words: string[] = [];
  let chunk = "";
  for (const character of text) {
    if (Buffer.byteLength(chunk + character) > ENCODED_WORD_BYTES) {
      words.push(chunk);
      chunk = "";
    }
    chunk += character;
  }
  if (chunk !== "") words.push(chunk);
  return words.map((word) => `=?UTF-8?B?${Buffer.from(word).toString("base64")}?=`).join(" ");
}

function createBoundary(): string {
  // `=_` never appears in quoted-printable or base64 text, so no part can end the multipart early.
  return `=_softure_${randomBytes(12).toString("hex")}`;
}

/** The content headers and body: text, text + html (alternative), and attachments around them (mixed). */
function buildBody(message: ProviderMessage): string[] {
  const textPart = buildTextPart("text/plain", message.text);
  const content = message.html === null ? textPart : buildMultipart("alternative", [textPart, buildTextPart("text/html", message.html)]);
  const attachments = message.attachments ?? [];
  const root = attachments.length === 0 ? content : buildMultipart("mixed", [content, ...attachments.map(buildAttachmentPart)]);
  return [...root.headers, "", ...root.body];
}

interface Part {
  readonly headers: readonly string[];
  readonly body: readonly string[];
}

function buildTextPart(type: "text/plain" | "text/html", text: string): Part {
  return {
    headers: [`Content-Type: ${type}; charset=utf-8`, "Content-Transfer-Encoding: quoted-printable"],
    body: encodeQuotedPrintable(text),
  };
}

function buildMultipart(subtype: "alternative" | "mixed", parts: readonly Part[]): Part {
  const boundary = createBoundary();
  const body = parts.flatMap((part) => [`--${boundary}`, ...part.headers, "", ...part.body]);
  return { headers: [formatHeader("Content-Type", `multipart/${subtype}; boundary="${boundary}"`)], body: [...body, `--${boundary}--`] };
}

function buildAttachmentPart(attachment: MailAttachment): Part {
  const base64 = Buffer.from(attachment.content.buffer, attachment.content.byteOffset, attachment.content.byteLength).toString("base64");
  const lines: string[] = [];
  for (let index = 0; index < base64.length; index += LINE_WIDTH) lines.push(base64.slice(index, index + LINE_WIDTH));
  return {
    headers: [
      formatHeader("Content-Type", `${attachment.contentType}; ${formatFilenameParameter("name", attachment.filename)}`),
      formatHeader("Content-Disposition", `attachment; ${formatFilenameParameter("filename", attachment.filename)}`),
      "Content-Transfer-Encoding: base64",
    ],
    body: lines,
  };
}

/** `filename="report.pdf"`, or RFC 2231 `filename*=UTF-8''…` for a name a quoted string cannot carry as it is. */
function formatFilenameParameter(parameter: string, filename: string): string {
  if (PRINTABLE_ASCII.test(filename) && !/["\\]/.test(filename)) return `${parameter}="${filename}"`;
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${parameter}*=UTF-8''${encoded}`;
}

/**
 * RFC 2045 §6.7 quoted-printable of UTF-8 text, lines ending in CRLF: printable ASCII but `=` stays, a space or tab
 * is encoded only at the end of a line, and soft breaks (`=`) keep every line at most 76 characters.
 */
export function encodeQuotedPrintable(text: string): string[] {
  const output: string[] = [];
  for (const line of text.replace(/\r\n|\r/g, "\n").split("\n")) {
    const bytes = Buffer.from(line);
    const tokens: string[] = [];
    bytes.forEach((byte, index) => {
      const isLast = index === bytes.length - 1;
      const isLiteral = (byte >= 33 && byte <= 126 && byte !== 61) || ((byte === 32 || byte === 9) && !isLast);
      tokens.push(isLiteral ? String.fromCharCode(byte) : `=${byte.toString(16).toUpperCase().padStart(2, "0")}`);
    });
    let current = "";
    for (const token of tokens) {
      // A soft break takes one character: a line holds 75 before it.
      if (current.length + token.length > LINE_WIDTH - 1) {
        output.push(`${current}=`);
        current = "";
      }
      current += token;
    }
    output.push(current);
  }
  return output;
}
