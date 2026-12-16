// Reading a message that arrived in a thread the module started: its text without the quoted part, and its kind. The
// rules are language-neutral where mail has headers for it (automatic replies, delivery reports) and English
// elsewhere; an app adds its own languages' quote markers and opt-out patterns in options.
import type { InboundMessage, ReplyKind } from "./contract.js";

const SIGNATURE_SEPARATOR = /^-- ?$/;
const BOUNCE_SENDERS = /^(mailer-daemon|postmaster|mail-daemon|mailerdaemon)@/i;
const AUTO_SUBJECT = /^\s*(auto(matic)?[ -]?(reply|response)|out of (the )?office|autoreply)\b/i;
const AUTO_PRECEDENCE = /^\s*(auto[_-]reply|bulk|junk|list)\s*$/i;

/** The reply's own text: everything before the first quoted line, quote marker or signature, trimmed. */
export function stripQuotedText(text: string, markers: readonly RegExp[]): string {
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

/** A delivery failure report: sent by a mailer daemon, or a `multipart/report` of delivery status. */
export function isBounce(message: InboundMessage): boolean {
  return (message.fromAddress !== null && BOUNCE_SENDERS.test(message.fromAddress)) || isDeliveryReport(message.contentType);
}

/** `multipart/report; report-type=delivery-status`, read without a regular expression (the header is the sender's). */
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

/** The kind of a message in a thread: bounce, then automatic reply, then opt-out by `optOutPatterns`, else reply. */
export function classifyReply(message: InboundMessage, ownText: string, optOutPatterns: readonly RegExp[]): ReplyKind {
  if (isBounce(message)) return "bounce";
  if (isAutoReply(message)) return "auto-reply";
  if (optOutPatterns.some((pattern) => pattern.test(ownText))) return "opt-out";
  return "reply";
}
