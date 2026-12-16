// The Gmail adapter against a fake Gmail API: the send body, error mapping, history pages, message parsing and the
// lookup by Message-ID. The credential comes from @softure-ai/connections (an API key credential here: it travels in
// the same Authorization header as an OAuth token, without the consent flow).
import { auth, AUTH_RATE_LIMIT_BUCKETS } from "@softure-ai/auth";
import { connections } from "@softure-ai/connections";
import { saveCredential } from "@softure-ai/connections/server";
import { createTestKeyring } from "@softure-ai/connections/testing";
import { createTestClock, defineSoftureConfig, type FetchFunction } from "@softure-ai/core";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { headerIp, security } from "@softure-ai/security";
import type { OutboundContext } from "@softure-ai/outbound";
import { gmailMailbox, htmlToText, toMailboxFailure } from "@softure-ai/outbound/gmail";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface Call {
  readonly url: string;
  readonly method: string;
  readonly body: unknown;
  readonly authorization: string | null;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function b64(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

function createFakeGmail(answer: (url: URL, method: string) => Response): { fetch: FetchFunction; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchFunction = (input, init) => {
    const url = new URL(String(input));
    const method = init.method ?? "GET";
    const headers = new Headers(init.headers);
    calls.push({ url: url.toString(), method, body: typeof init.body === "string" ? JSON.parse(init.body) : null, authorization: headers.get("authorization") });
    return Promise.resolve(answer(url, method));
  };
  return { fetch, calls };
}

describe("gmailMailbox", () => {
  let database: TestDatabase;
  let ctx: OutboundContext;

  beforeEach(async () => {
    const config = defineSoftureConfig({
      database: { url: "pglite://" },
      locale: "en",
      timezone: "UTC",
      appOrigin: "https://app.example.com",
      modules: [
        security({ clientIp: headerIp("x-real-ip"), buckets: AUTH_RATE_LIMIT_BUCKETS, cleanupProbability: 0 }),
        auth({ password: { scrypt: { cost: 2 ** 10 } } }),
        connections({ providers: [{ kind: "api_key", id: "google", label: { en: "Google" } }] }),
      ],
    });
    database = await createTestDatabase(config.modules);
    ctx = { db: database.db, clock: createTestClock(new Date("2026-12-16T10:00:00Z")), config };
    const connectionsCtx = { ...ctx, env: createTestKeyring() };
    ctx = connectionsCtx;
    await saveCredential(connectionsCtx, { provider: "google", credential: { kind: "api_key", apiKey: "token-1" }, actorId: null });
  });
  afterEach(() => database.close());

  it("sends the raw message as base64url into the thread and reads the Message-ID Gmail gave it", async () => {
    const gmail = createFakeGmail((_url, method) =>
      method === "POST" ? json(200, { id: "m1", threadId: "t1" }) : json(200, { id: "m1", threadId: "t1", payload: { headers: [{ name: "Message-Id", value: "<gmail-1@mail.gmail.com>" }] } }),
    );
    const mailbox = gmailMailbox({ provider: "google", fetch: gmail.fetch });
    expect(await mailbox.send(ctx, { raw: "Subject: Hi\r\n\r\nHello", threadId: "t0" })).toEqual({ ok: true, value: { id: "m1", threadId: "t1", messageId: "<gmail-1@mail.gmail.com>" } });
    expect(gmail.calls).toEqual([
      { url: "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", method: "POST", body: { raw: b64("Subject: Hi\r\n\r\nHello"), threadId: "t0" }, authorization: "Bearer token-1" },
      {
        url: "https://gmail.googleapis.com/gmail/v1/users/me/messages/m1?format=metadata&metadataHeaders=Message-ID&metadataHeaders=X-Entity-Ref-ID",
        method: "GET",
        body: null,
        authorization: "Bearer token-1",
      },
    ]);
  });

  it("keeps a send as sent when reading its Message-ID fails", async () => {
    const gmail = createFakeGmail((_url, method) => (method === "POST" ? json(200, { id: "m1", threadId: "t1" }) : json(400, {})));
    expect(await gmailMailbox({ provider: "google", fetch: gmail.fetch }).send(ctx, { raw: "x" })).toEqual({ ok: true, value: { id: "m1", threadId: "t1" } });
  });

  it("maps a refused message, a refused account and a rate limit", async () => {
    for (const [status, expected] of [
      [400, { ok: false, error: "outbound.rejected", httpStatus: 400 }],
      [403, { ok: false, error: "outbound.mailbox_refused", httpStatus: 403 }],
      [429, { ok: false, error: "outbound.unavailable", httpStatus: 429, retryAfterSeconds: 120 }],
      [503, { ok: false, error: "outbound.unavailable", httpStatus: 503 }],
    ] as const) {
      const gmail = createFakeGmail(() => json(status, { error: { code: status } }, status === 429 ? { "retry-after": "120" } : {}));
      expect(await gmailMailbox({ provider: "google", fetch: gmail.fetch }).send(ctx, { raw: "x" })).toEqual(expected);
    }
  });

  it("refuses the mailbox when the connection is missing", async () => {
    const gmail = createFakeGmail(() => json(200, {}));
    const result = await gmailMailbox({ provider: "google", accountId: "other", fetch: gmail.fetch }).getCursor(ctx);
    expect(result).toMatchObject({ ok: false, error: "outbound.mailbox_refused" });
    expect(gmail.calls).toEqual([]);
  });

  it("finds a sent message by the reference header among the recipient's sent messages", async () => {
    const gmail = createFakeGmail((url) => {
      if (url.pathname.endsWith("/messages")) return json(200, { messages: [{ id: "m1", threadId: "t1" }, { id: "m2", threadId: "t2" }] });
      const reference = url.pathname.endsWith("/m2") ? "<a@example.com>" : "<other@example.com>";
      return json(200, { id: "x", threadId: "x", payload: { headers: [{ name: "Message-ID", value: "<gmail@mail.gmail.com>" }, { name: "X-Entity-Ref-ID", value: reference }] } });
    });
    const mailbox = gmailMailbox({ provider: "google", fetch: gmail.fetch });
    const lookup = { messageId: "<a@example.com>", to: "jan@example.org", sentAfter: new Date("2026-12-16T09:00:00Z") };
    expect(await mailbox.findSentMessage(ctx, lookup)).toEqual({ ok: true, value: { id: "m2", threadId: "t2", messageId: "<gmail@mail.gmail.com>" } });
    expect(new URL(gmail.calls[0]?.url ?? "").searchParams.get("q")).toBe("in:sent to:jan@example.org after:1797411540");
    expect(await mailbox.findSentMessage(ctx, { ...lookup, messageId: "<b@example.com>" })).toEqual({ ok: true, value: null });
  });

  it("reads the history point and follows history pages of the inbox", async () => {
    const gmail = createFakeGmail((url) => {
      if (url.pathname.endsWith("/profile")) return json(200, { historyId: "500" });
      if (url.searchParams.get("pageToken") === null) {
        return json(200, { historyId: "510", nextPageToken: "p2", history: [{ messagesAdded: [{ message: { id: "a" } }, { message: { id: "b" } }] }] });
      }
      return json(200, { historyId: "512", history: [{ messagesAdded: [{ message: { id: "b" } }, { message: { id: "c" } }] }] });
    });
    const mailbox = gmailMailbox({ provider: "google", fetch: gmail.fetch });
    expect(await mailbox.getCursor(ctx)).toEqual({ ok: true, value: "500" });
    expect(await mailbox.listChanges(ctx, "500")).toEqual({ ok: true, value: { messageIds: ["a", "b", "c"], cursor: "512" } });
    const history = new URL(gmail.calls[1]?.url ?? "");
    expect(Object.fromEntries(history.searchParams)).toEqual({ startHistoryId: "500", historyTypes: "messageAdded", labelId: "INBOX", maxResults: "500" });
  });

  it("answers an expired history point", async () => {
    const gmail = createFakeGmail(() => json(404, { error: { code: 404 } }));
    expect(await gmailMailbox({ provider: "google", fetch: gmail.fetch }).listChanges(ctx, "1")).toEqual({ ok: false, error: "outbound.cursor_expired" });
  });

  it("reads a message's headers, sender and plain text, and a missing one as null", async () => {
    const gmail = createFakeGmail((url) => {
      if (url.pathname.endsWith("/gone")) return json(404, {});
      return json(200, {
        id: "r1",
        threadId: "t1",
        internalDate: "1797415200000",
        payload: {
          mimeType: "multipart/alternative",
          headers: [
            { name: "From", value: "Bob <Bob@Example.org>" },
            { name: "Subject", value: "Re: Quick question" },
            { name: "Auto-Submitted", value: "no" },
            { name: "Content-Type", value: 'multipart/alternative; boundary="x"' },
          ],
          parts: [
            { mimeType: "text/plain", headers: [{ name: "Content-Type", value: "text/plain; charset=UTF-8" }], body: { data: b64("Grüße, yes.\r\n> quoted") } },
            { mimeType: "text/html", headers: [], body: { data: b64("<p>ignored</p>") } },
          ],
        },
      });
    });
    const mailbox = gmailMailbox({ provider: "google", fetch: gmail.fetch });
    expect(await mailbox.getMessage(ctx, "r1")).toEqual({
      ok: true,
      value: {
        id: "r1",
        threadId: "t1",
        receivedAt: new Date(1797415200000),
        headers: { from: ["Bob <Bob@Example.org>"], subject: ["Re: Quick question"], "auto-submitted": ["no"], "content-type": ['multipart/alternative; boundary="x"'] },
        fromAddress: "bob@example.org",
        subject: "Re: Quick question",
        text: "Grüße, yes.\r\n> quoted",
        contentType: 'multipart/alternative; boundary="x"',
      },
    });
    expect(await mailbox.getMessage(ctx, "gone")).toEqual({ ok: true, value: null });
  });

  it("reads an HTML-only message as text", () => {
    expect(htmlToText("<div>Hello&nbsp;Bob</div><p>Line<br>two &amp; more</p><style>p{}</style>")).toBe("Hello Bob\nLine\ntwo & more");
  });

  it("drops script content, an unclosed tag and decodes entities once", () => {
    expect(htmlToText('<SCRIPT type="x">alert(1)</SCRIPT>Hi <b class="a">there</b><br/>&amp;lt; <unclosed')).toBe("Hi there\n&lt;");
  });

  it("reads hostile HTML in linear time", () => {
    const started = performance.now();
    expect(htmlToText("<style".repeat(50_000))).toBe("");
    expect(htmlToText("<style>".repeat(50_000))).toBe("");
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("maps connection codes that can heal to unavailable", () => {
    expect(toMailboxFailure({ ok: false, error: "connections.refresh_failed", httpStatus: 500 } as never)).toEqual({ ok: false, error: "outbound.unavailable" });
    expect(toMailboxFailure({ ok: false, error: "connections.reconnect_required" })).toEqual({ ok: false, error: "outbound.mailbox_refused" });
  });
});
