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
const AUTO_PRECEDENCE = /^\s*(auto[_-]reply|bulk|junk|list)\s*$/i;

/** The reply's own text: everything before the first quoted line, quote marker or signature separator, trimmed. */
export function stripQuotedText(text: string, markers: readonly RegExp[] = DEFAULT_QUOTE_MARKERS): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const end = lines.findIndex((line) => {
    const trimmed = line.trim();
    return trimmed.startsWith(">") || SIGNATURE_SEPARATOR.test(line) || markers.some((marker) => marker.test(trimmed));
  });
  return (end === -1 ? lines : lines.slice(0, end)).join("\n").trim();
}

function getHeader(message: InboundMessage, name: string): readonly string[] {
  return message.headers[name] ?? [];
}

/** A delivery failure report: from a mailer daemon, or a `multipart/report` of delivery status. */
export function isBounce(message: InboundMessage): boolean {
  return (message.fromAddress !== null && BOUNCE_SENDERS.test(message.fromAddress)) || isDeliveryReport(message.contentType);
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

/** The kind of a message: a bounce, then an automatic reply, then an opt-out by `optOutPatterns`, else a reply. */
export function classifyReply(message: InboundMessage, ownText: string, optOutPatterns: readonly RegExp[] = DEFAULT_OPT_OUT_PATTERNS): ReplyKind {
  if (isBounce(message)) return "bounce";
  if (isAutoReply(message)) return "auto-reply";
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
