// Reading replies: the quoted part cut off, and the kind by headers, sender and patterns.
import { classifyReply, DEFAULT_OPT_OUT_PATTERNS, DEFAULT_QUOTE_MARKERS, stripQuotedText, type InboundMessage } from "@softure-ai/outbound";
import { describe, expect, it } from "vitest";

function createMessage(overrides: Partial<InboundMessage> = {}): InboundMessage {
  return {
    id: "r1",
    threadId: "t1",
    receivedAt: new Date("2026-12-16T10:00:00Z"),
    headers: {},
    fromAddress: "bob@example.org",
    subject: "Re: Quick question",
    text: "Sounds good.",
    contentType: "text/plain; charset=UTF-8",
    ...overrides,
  };
}

describe("stripQuotedText", () => {
  it("cuts at the first quoted line", () => {
    expect(stripQuotedText("Yes, please.\n\n> Hello Bob,\n> how are you?", DEFAULT_QUOTE_MARKERS)).toBe("Yes, please.");
  });

  it("cuts at an English quote header and at a signature", () => {
    expect(stripQuotedText("Sure.\r\nOn Wed, 16 Dec 2026 at 09:15, Ann <ann@example.com> wrote:\r\nHello", DEFAULT_QUOTE_MARKERS)).toBe("Sure.");
    expect(stripQuotedText("Sure.\n-- \nBob, CEO", DEFAULT_QUOTE_MARKERS)).toBe("Sure.");
    expect(stripQuotedText("Sure.\n-----Original Message-----\nFrom: Ann", DEFAULT_QUOTE_MARKERS)).toBe("Sure.");
  });

  it("cuts at a marker the app adds", () => {
    expect(stripQuotedText("Gerne.\nAm 16.12.2026 schrieb Ann:\n> Hello", [...DEFAULT_QUOTE_MARKERS, /^Am .+ schrieb .+:$/])).toBe("Gerne.");
  });

  it("keeps a text without quotes whole and an empty one empty", () => {
    expect(stripQuotedText("  Line one\nLine two  ", DEFAULT_QUOTE_MARKERS)).toBe("Line one\nLine two");
    expect(stripQuotedText("> only a quote", DEFAULT_QUOTE_MARKERS)).toBe("");
  });
});

describe("classifyReply", () => {
  it("reads a delivery report or a mailer daemon as a bounce", () => {
    expect(classifyReply(createMessage({ fromAddress: "mailer-daemon@googlemail.com" }), "", DEFAULT_OPT_OUT_PATTERNS)).toBe("bounce");
    expect(classifyReply(createMessage({ contentType: 'multipart/report; report-type="delivery-status"; boundary="x"' }), "", DEFAULT_OPT_OUT_PATTERNS)).toBe("bounce");
    expect(classifyReply(createMessage({ contentType: "Multipart/Report; boundary=x;\r\n Report-Type = delivery-status" }), "", DEFAULT_OPT_OUT_PATTERNS)).toBe("bounce");
    expect(classifyReply(createMessage({ contentType: "multipart/report; report-type=disposition-notification" }), "", DEFAULT_OPT_OUT_PATTERNS)).toBe("reply");
  });

  it("reads automatic replies by their headers and subject", () => {
    expect(classifyReply(createMessage({ headers: { "auto-submitted": ["auto-replied"] } }), "Away", DEFAULT_OPT_OUT_PATTERNS)).toBe("auto-reply");
    expect(classifyReply(createMessage({ headers: { "x-autoreply": ["yes"] } }), "Away", DEFAULT_OPT_OUT_PATTERNS)).toBe("auto-reply");
    expect(classifyReply(createMessage({ headers: { precedence: ["auto_reply"] } }), "Away", DEFAULT_OPT_OUT_PATTERNS)).toBe("auto-reply");
    expect(classifyReply(createMessage({ subject: "Out of Office: back on Monday" }), "Away", DEFAULT_OPT_OUT_PATTERNS)).toBe("auto-reply");
  });

  it("does not read Auto-Submitted: no as automatic", () => {
    expect(classifyReply(createMessage({ headers: { "auto-submitted": ["no"] } }), "Sounds good.", DEFAULT_OPT_OUT_PATTERNS)).toBe("reply");
  });

  it("reads an opt-out by the patterns", () => {
    expect(classifyReply(createMessage(), "STOP", DEFAULT_OPT_OUT_PATTERNS)).toBe("opt-out");
    expect(classifyReply(createMessage(), "Thanks, but we are not interested.", DEFAULT_OPT_OUT_PATTERNS)).toBe("opt-out");
    expect(classifyReply(createMessage(), "Nein, danke.", [/^\W*nein\b/i])).toBe("opt-out");
  });

  it("reads anything else as a reply", () => {
    expect(classifyReply(createMessage(), "Sounds good, call me tomorrow.", DEFAULT_OPT_OUT_PATTERNS)).toBe("reply");
  });
});
