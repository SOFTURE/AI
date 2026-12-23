// Reading a message that arrived in a conversation a one-to-one mail started: its own text without the quoted part,
// and its kind. Headers decide where mail has them (automatic replies, delivery reports); the text patterns are English
// and an app adds its languages. Everything here reads the sender's text, so it scans by index or with anchored,
// linear patterns: no pattern can be made to backtrack for long.
import type { InboundMessage, ReplyKind } from "./contract.js";

/** Lines that start the quoted part of a reply in English mail clients; an app adds its own languages. */
export const DEFAULT_QUOTE_MARKERS: readonly RegExp[] = [/^On .+ wrote:\s*$/, /^-{2,}\s*Original Message\s*-{2,}/i, /^From: .+$/, /^_{5,}$/];

/** A reply that says it wants no more mail, in English; an app adds its own languages. */
export const DEFAULT_OPT_OUT_PATTERNS: readonly RegExp[] = [
  /^\W*(stop|unsubscribe|remove me)\b/i,
  /\b(not interested|no thanks|do not (contact|email|write)|don't (contact|email|write)|take me off|remove me from)\b/i,
];

const SIGNATURE_SEPARATOR = /^-- ?$/;
const BOUNCE_SENDERS = /^(mailer-daemon|postmaster|mail-daemon|mailerdaemon)@/i;
const AUTO_SUBJECT = /^\s*(auto(matic)?[ -]?(reply|response)|out of (the )?office|autoreply)\b/i;
const DELAY_SUBJECT =
  /^\s*(delivery status notification \(delay\)|delayed mail\b|delivery delayed\b|mail delivery delayed\b|warning: (message \S+ delayed|could not send message for past))/i;
const DELIVERY_ACTION = /^\s*action:\s*(\w+)\s*$/i;
const AUTO_PRECEDENCE = /^\s*(auto[_-]reply|bulk|junk|list)\s*$/i;

/** Lines an attribution can wrap over: mail programs wrap at 78 characters, so a long name or date takes two or three. */
const MAX_MARKER_LINES = 3;

function isQuoted(line: string): boolean {
  return line.trim().startsWith(">");
}

function isMarker(text: string, markers: readonly RegExp[]): boolean {
  return markers.some((marker) => marker.test(text));
}

/**
 * How many lines from `start` form a quote marker: one when the line is a marker itself, two or three when it is
 * an attribution wrapped over them, 0 when none. A window holds only non-empty, unquoted lines, and none of its later
 * lines is a marker on its own, so a line of the sender's own text right above a real attribution stays.
 */
function getMarkerLength(lines: readonly string[], start: number, markers: readonly RegExp[]): number {
  const first = lines[start]?.trim() ?? "";
  if (isMarker(first, markers)) return 1;
  let joined = first;
  for (let length = 2; length <= MAX_MARKER_LINES && start + length - 1 < lines.length; length += 1) {
    const line = lines[start + length - 1]?.trim() ?? "";
    if (line === "" || isQuoted(line) || SIGNATURE_SEPARATOR.test(line) || isMarker(line, markers)) return 0;
    joined = `${joined} ${line}`;
    if (isMarker(joined, markers)) return length;
  }
  return 0;
}

/** The index of the first non-empty line from `start`, or `lines.length`. */
function findNextContentLine(lines: readonly string[], start: number): number {
  let index = start;
  while (index < lines.length && (lines[index] ?? "").trim() === "") index += 1;
  return index;
}

/**
 * The reply's own text, wherever it stands: quoted lines go, so an answer below a quote or between its lines stays.
 * A marker (also one wrapped over up to three lines) followed by a quote is an attribution and only it goes; a marker
 * followed by unquoted text starts a forwarded or Outlook-style original, and the rest goes. A signature is skipped
 * up to the next quoted line. The result is trimmed, with at most one empty line in a row.
 */
export function stripQuotedText(text: string, markers: readonly RegExp[] = DEFAULT_QUOTE_MARKERS): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];
  let isInSignature = false;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (isQuoted(line)) {
      isInSignature = false;
      index += 1;
      continue;
    }
    const markerLength = line.trim() === "" ? 0 : getMarkerLength(lines, index, markers);
    if (markerLength > 0) {
      const next = findNextContentLine(lines, index + markerLength);
      if (next < lines.length && isQuoted(lines[next] ?? "")) {
        index += markerLength;
        continue;
      }
      break;
    }
    if (SIGNATURE_SEPARATOR.test(line)) isInSignature = true;
    else if (!isInSignature) kept.push(line);
    index += 1;
  }
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function getHeader(message: InboundMessage, name: string): readonly string[] {
  return message.headers[name] ?? [];
}

/** A delivery report: from a mailer daemon, or a `multipart/report` of delivery status. */
function isDeliveryMessage(message: InboundMessage): boolean {
  return (message.fromAddress !== null && BOUNCE_SENDERS.test(message.fromAddress)) || isDeliveryReport(message.contentType);
}

/** The `Action:` values of a delivery report's text, one per recipient, lowercase. */
function getDeliveryActions(text: string): readonly string[] {
  return text.split("\n").flatMap((line) => {
    const action = DELIVERY_ACTION.exec(line)?.[1];
    return action === undefined ? [] : [action.toLowerCase()];
  });
}

/**
 * A delivery report that the mail is only delayed and may still arrive: `Action: delayed` and no failed recipient in
 * its text, or a delay subject (Gmail, Postfix, Sendmail, Exchange). Not a bounce: the address is not suppressed.
 */
export function isDelayNotice(message: InboundMessage): boolean {
  if (!isDeliveryMessage(message)) return false;
  const actions = getDeliveryActions(message.text);
  if (actions.includes("failed")) return false;
  return actions.includes("delayed") || DELAY_SUBJECT.test(message.subject);
}

/** A delivery failure report: from a mailer daemon, or a `multipart/report` of delivery status, and not a delay notice. */
export function isBounce(message: InboundMessage): boolean {
  return isDeliveryMessage(message) && !isDelayNotice(message);
}

/** `multipart/report; report-type=delivery-status`, read without a pattern (the header is the sender's). */
function isDeliveryReport(contentType: string): boolean {
  const compact = contentType.toLowerCase().split(/\s/).join("").replaceAll('"', "");
  return compact.startsWith("multipart/report;") && compact.includes(";report-type=delivery-status");
}

/** An automatic answer: `Auto-Submitted` other than `no`, an autoreply header, an automatic `Precedence`, or its subject. */
export function isAutoReply(message: InboundMessage): boolean {
  if (getHeader(message, "auto-submitted").some((value) => value.trim().toLowerCase() !== "no")) return true;
  if (getHeader(message, "x-autoreply").length > 0 || getHeader(message, "x-autorespond").length > 0) return true;
  if (getHeader(message, "precedence").some((value) => AUTO_PRECEDENCE.test(value))) return true;
  return AUTO_SUBJECT.test(message.subject);
}

/**
 * The kind of a message: a bounce, then an automatic reply (a delay notice included), then an opt-out by
 * `optOutPatterns`, else a reply.
 */
export function classifyReply(message: InboundMessage, ownText: string, optOutPatterns: readonly RegExp[] = DEFAULT_OPT_OUT_PATTERNS): ReplyKind {
  if (isBounce(message)) return "bounce";
  if (isDelayNotice(message) || isAutoReply(message)) return "auto-reply";
  if (optOutPatterns.some((pattern) => pattern.test(ownText))) return "opt-out";
  return "reply";
}

const SKIPPED_ELEMENTS = new Set(["script", "style"]);
const LINE_BREAKS = new Set(["br", "/p", "/div", "/li", "/tr", "/h1", "/h2", "/h3", "/h4", "/h5", "/h6"]);
const ENTITIES: Readonly<Record<string, string>> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };

/** `p` for `<p class="x">`, `/p` for `</p>`, `br` for `<br/>`. */
function getTagName(tag: string): string {
  const name = tag.trimStart().toLowerCase();
  let end = name.startsWith("/") ? 1 : 0;
  while (end < name.length && /[a-z0-9]/.test(name.charAt(end))) end += 1;
  return name.slice(0, end);
}

/**
 * HTML as plain text: block ends as new lines, tags and script or style content removed, the common entities decoded
 * in one pass. A linear scan, because the HTML is a received message's. The result is text for reading and
 * classification, never rendered as HTML.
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
