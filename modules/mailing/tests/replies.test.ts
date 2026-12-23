// Reading replies: the quoted part cut off, the kind by headers, sender and patterns, and HTML read as text.
import { classifyReply, DEFAULT_OPT_OUT_PATTERNS, DEFAULT_QUOTE_MARKERS, htmlToText, isBounce, isDelayNotice, stripQuotedText, type InboundMessage } from "@softure-ai/mailing";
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
    expect(stripQuotedText("Yes, please.\n\n> Hello Bob,\n> how are you?")).toBe("Yes, please.");
  });

  it("cuts at an English quote header, a forwarded header and a signature", () => {
    expect(stripQuotedText("Sure.\r\nOn Wed, 16 Dec 2026 at 09:15, Ann <ann@example.com> wrote:\r\nHello")).toBe("Sure.");
    expect(stripQuotedText("Sure.\n-- \nBob, CEO")).toBe("Sure.");
    expect(stripQuotedText("Sure.\n-----Original Message-----\nFrom: Ann")).toBe("Sure.");
    expect(stripQuotedText("Sure.\n________________\nFrom: Ann")).toBe("Sure.");
  });

  it("cuts at a marker the app adds", () => {
    expect(stripQuotedText("Gerne.\nAm 16.12.2026 schrieb Ann:\n> Hello", [...DEFAULT_QUOTE_MARKERS, /^Am .+ schrieb .+:$/])).toBe("Gerne.");
  });

  it("keeps a text without quotes whole and leaves a quote alone empty", () => {
    expect(stripQuotedText("  Line one\nLine two  ")).toBe("Line one\nLine two");
    expect(stripQuotedText("> only a quote")).toBe("");
    expect(stripQuotedText("")).toBe("");
  });

  it("keeps an answer written below a quote or between quoted lines (issue #2011)", () => {
    expect(stripQuotedText("On Mon, 5 Jan 2026 at 10:00, Ann <ann@example.com> wrote:\n> May we write?\n\nno thanks")).toBe("no thanks");
    expect(stripQuotedText("> Hello Bob,\n> May we write?\nno thanks\n> Best, Ann\nreally not")).toBe("no thanks\nreally not");
    expect(stripQuotedText("Hi Ann,\n> May we write?\nNo.\n-- \nBob, CEO\n> Best, Ann")).toBe("Hi Ann,\nNo.");
  });

  it("reads an attribution wrapped over a few lines as a marker (issue #2011)", () => {
    expect(stripQuotedText("Sure.\n\nOn Mon, 5 Jan 2026 at 10:00, Ann Example\n<ann@example.com> wrote:\n> Hello")).toBe("Sure.");
    expect(stripQuotedText("Sure.\nOn Mon, 5 Jan 2026 at 10:00,\nAnn Example\n<ann@example.com> wrote:\nHello")).toBe("Sure.");
  });

  it("keeps a line of its own above an attribution", () => {
    expect(stripQuotedText("On second thought, no thanks.\nOn Mon, 5 Jan 2026, Ann <ann@example.com> wrote:\n> May we write?")).toBe("On second thought, no thanks.");
  });

  it("drops an unquoted original after a forwarded header, also with quoted lines in it", () => {
    expect(stripQuotedText("Sure.\n\nFrom: Ann <ann@example.com>\nSent: Monday\n\nMay we write?\n> older\nmore")).toBe("Sure.");
  });

  it("reads many wrapped-looking lines in linear time", () => {
    const started = performance.now();
    const text = `${"On a b c\n".repeat(30_000)}> q\n${"x ".repeat(50_000)}`;
    expect(stripQuotedText(text).endsWith("x")).toBe(true);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("reads a long hostile line in linear time", () => {
    const started = performance.now();
    expect(stripQuotedText(`On ${"a ".repeat(100_000)}`)).toBe(`On ${"a ".repeat(100_000)}`.trim());
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("classifyReply", () => {
  it("reads a delivery report or a mailer daemon as a bounce", () => {
    expect(classifyReply(createMessage({ fromAddress: "mailer-daemon@googlemail.com" }), "")).toBe("bounce");
    expect(classifyReply(createMessage({ fromAddress: "postmaster@example.org" }), "")).toBe("bounce");
    expect(classifyReply(createMessage({ contentType: 'multipart/report; report-type="delivery-status"; boundary="x"' }), "")).toBe("bounce");
    expect(classifyReply(createMessage({ contentType: "Multipart/Report; boundary=x;\r\n Report-Type = delivery-status" }), "")).toBe("bounce");
    expect(classifyReply(createMessage({ contentType: "multipart/report; report-type=disposition-notification" }), "")).toBe("reply");
  });

  it("reads a delay notice as an automatic reply, not a bounce (issue #2011)", () => {
    const report = 'multipart/report; report-type="delivery-status"; boundary="x"';
    const delays = [
      createMessage({ fromAddress: "mailer-daemon@googlemail.com", subject: "Delivery Status Notification (Delay)", contentType: report }),
      createMessage({ fromAddress: "mailer-daemon@example.org", subject: "Warning: message 4AbC delayed 4 hours" }),
      createMessage({ fromAddress: "mailer-daemon@example.org", subject: "Delayed Mail (still being retried)" }),
      createMessage({ fromAddress: "postmaster@example.org", subject: "Delivery delayed:Quick question" }),
      createMessage({ fromAddress: "mailer-daemon@example.org", subject: "Undelivered Mail", text: "Reporting-MTA: dns; mx.example.org\n\nAction: delayed\nStatus: 4.4.7" }),
    ];
    for (const message of delays) {
      expect(isDelayNotice(message)).toBe(true);
      expect(isBounce(message)).toBe(false);
      expect(classifyReply(message, "")).toBe("auto-reply");
    }
  });

  it("keeps a failure report a bounce", () => {
    const failed = createMessage({ fromAddress: "mailer-daemon@googlemail.com", subject: "Delivery Status Notification (Failure)", text: "Action: failed\nStatus: 5.1.1" });
    expect(isDelayNotice(failed)).toBe(false);
    expect(classifyReply(failed, "")).toBe("bounce");
    expect(isDelayNotice(createMessage({ subject: "Re: sorry for the delay" }))).toBe(false);
  });

  it("reads automatic replies by their headers and subject", () => {
    expect(classifyReply(createMessage({ headers: { "auto-submitted": ["auto-replied"] } }), "Away")).toBe("auto-reply");
    expect(classifyReply(createMessage({ headers: { "x-autoreply": ["yes"] } }), "Away")).toBe("auto-reply");
    expect(classifyReply(createMessage({ headers: { "x-autorespond": ["yes"] } }), "Away")).toBe("auto-reply");
    expect(classifyReply(createMessage({ headers: { precedence: ["auto_reply"] } }), "Away")).toBe("auto-reply");
    expect(classifyReply(createMessage({ subject: "Out of Office: back on Monday" }), "Away")).toBe("auto-reply");
    expect(classifyReply(createMessage({ subject: "Automatic reply: Quick question" }), "Away")).toBe("auto-reply");
  });

  it("does not read Auto-Submitted: no as automatic", () => {
    expect(classifyReply(createMessage({ headers: { "auto-submitted": ["no"] } }), "Sounds good.")).toBe("reply");
  });

  it("puts a bounce before an automatic reply and an automatic reply before an opt-out", () => {
    expect(classifyReply(createMessage({ fromAddress: "mailer-daemon@example.org", subject: "Auto-reply" }), "stop")).toBe("bounce");
    expect(classifyReply(createMessage({ subject: "Out of office" }), "unsubscribe")).toBe("auto-reply");
  });

  it("reads an opt-out by the patterns", () => {
    expect(classifyReply(createMessage(), "STOP")).toBe("opt-out");
    expect(classifyReply(createMessage(), "Thanks, but we are not interested.")).toBe("opt-out");
    expect(classifyReply(createMessage(), "Please take me off your list.")).toBe("opt-out");
    expect(classifyReply(createMessage(), "Nein, danke.", [...DEFAULT_OPT_OUT_PATTERNS, /^\W*nein\b/i])).toBe("opt-out");
  });

  it("reads an opt-out written below the quote (issue #2011)", () => {
    expect(classifyReply(createMessage(), stripQuotedText("On Mon, 5 Jan 2026, Ann <ann@example.com> wrote:\n> May we write?\nno thanks"))).toBe("opt-out");
  });

  it("reads anything else as a reply", () => {
    expect(classifyReply(createMessage(), "Sounds good, call me tomorrow.")).toBe("reply");
    expect(classifyReply(createMessage(), "")).toBe("reply");
  });
});

describe("htmlToText", () => {
  it("reads block ends as new lines and decodes the common entities", () => {
    expect(htmlToText("<div>Hello&nbsp;Bob</div><p>Line<br>two &amp; more</p><style>p{}</style>")).toBe("Hello Bob\nLine\ntwo & more");
  });

  it("drops script content and an unclosed tag, and decodes entities once", () => {
    expect(htmlToText('<SCRIPT type="x">alert(1)</SCRIPT>Hi <b class="a">there</b><br/>&amp;lt; <unclosed')).toBe("Hi there\n&lt;");
  });

  it("keeps at most one empty line between blocks", () => {
    expect(htmlToText("<p>a</p><br><br><br><p>b</p>")).toBe("a\n\nb");
  });

  it("reads hostile HTML in linear time", () => {
    const started = performance.now();
    expect(htmlToText("<style".repeat(50_000))).toBe("");
    expect(htmlToText("<style>".repeat(50_000))).toBe("");
    expect(htmlToText("<".repeat(100_000))).toBe("");
    expect(performance.now() - started).toBeLessThan(500);
  });
});
