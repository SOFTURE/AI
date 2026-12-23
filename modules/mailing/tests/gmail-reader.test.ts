// The Gmail reader: the history point, history pages of the inbox, a message read as text, and failures.
import { GMAIL_HISTORY_MAX_PAGES, gmailReader, type GmailTokenResult } from "@softure-ai/mailing";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

interface Request {
  readonly url: URL;
  readonly init: RequestInit;
}

type Handler = (url: URL) => { readonly status: number; readonly body: unknown; readonly headers?: Record<string, string> };

function createFetch(handler: Handler) {
  const requests: Request[] = [];
  const fetchImpl: typeof fetch = (url, init) => {
    const href = url instanceof URL ? url.href : typeof url === "string" ? url : url.url;
    const parsed = new URL(href);
    requests.push({ url: parsed, init: init ?? {} });
    const answer = handler(parsed);
    return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json", ...answer.headers } }));
  };
  return { fetch: fetchImpl, requests };
}

const ok = (accessToken: string): GmailTokenResult => ({ ok: true, value: { accessToken } });
const signal = new AbortController().signal;
const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64url");

function createReader(handler: Handler, options: { readonly labelId?: string; readonly labelIds?: readonly string[] } = {}) {
  const fake = createFetch(handler);
  return { reader: gmailReader({ getAccessToken: () => Promise.resolve(ok("token-1")), fetch: fake.fetch, ...options }), requests: fake.requests };
}

describe("gmailReader", () => {
  let consoleError: MockInstance;
  beforeEach(() => {
    consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  it("reads the history point from the profile with the account's token", async () => {
    const { reader, requests } = createReader(() => ({ status: 200, body: { historyId: "500", emailAddress: "x" } }));
    await expect(reader.getCursor({ signal })).resolves.toEqual({ status: "ok", cursor: "500" });
    expect(requests[0]?.url.href).toBe("https://gmail.googleapis.com/gmail/v1/users/me/profile");
    expect(new Headers(requests[0]?.init.headers).get("authorization")).toBe("Bearer token-1");
  });

  it("follows history pages of the inbox and lists each added message once", async () => {
    const { reader, requests } = createReader((url) => {
      if (url.searchParams.get("pageToken") === null) {
        return { status: 200, body: { historyId: "510", nextPageToken: "p2", history: [{ id: "501", messagesAdded: [{ message: { id: "a" } }, { message: { id: "b" } }] }] } };
      }
      return { status: 200, body: { historyId: "512", history: [{ id: "511", messagesAdded: [{ message: { id: "b" } }, { message: { id: "c" } }] }] } };
    });
    await expect(reader.listChanges("500", { signal })).resolves.toEqual({ status: "ok", messageIds: ["a", "b", "c"], cursor: "512", hasMore: false });
    expect(Object.fromEntries(requests[0]?.url.searchParams ?? [])).toEqual({ startHistoryId: "500", historyTypes: "messageAdded", labelId: "INBOX", maxResults: "500" });
    expect(requests[1]?.url.searchParams.get("pageToken")).toBe("p2");
  });

  it("reads another label and an empty history", async () => {
    const { reader, requests } = createReader(() => ({ status: 200, body: { historyId: "600" } }));
    const labelled = gmailReader({ getAccessToken: () => Promise.resolve(ok("t")), fetch: createFetch(() => ({ status: 200, body: { historyId: "600" } })).fetch, labelId: "Label_7" });
    await expect(reader.listChanges("600", { signal })).resolves.toEqual({ status: "ok", messageIds: [], cursor: "600", hasMore: false });
    await expect(labelled.listChanges("600", { signal })).resolves.toEqual({ status: "ok", messageIds: [], cursor: "600", hasMore: false });
    expect(requests[0]?.url.searchParams.get("labelId")).toBe("INBOX");
  });

  it("reads several labels from one history point and lists each message once", async () => {
    const { reader, requests } = createReader(
      (url) => {
        if (url.searchParams.get("pageToken") === null) {
          return {
            status: 200,
            body: {
              historyId: "810",
              nextPageToken: "p2",
              history: [
                { id: "801", messagesAdded: [{ message: { id: "inbox", labelIds: ["INBOX", "UNREAD"] } }, { message: { id: "sent", labelIds: ["SENT"] } }] },
                { id: "802", messagesAdded: [{ message: { id: "spam", labelIds: ["SPAM"] } }] },
              ],
            },
          };
        }
        return {
          status: 200,
          body: {
            historyId: "812",
            history: [{ id: "811", messagesAdded: [{ message: { id: "spam", labelIds: ["SPAM"] } }, { message: { id: "unlabelled" } }, { message: { id: "draft", labelIds: ["DRAFT"] } }] }],
          },
        };
      },
      { labelIds: ["INBOX", "SPAM"] },
    );
    await expect(reader.listChanges("800", { signal })).resolves.toEqual({ status: "ok", messageIds: ["inbox", "spam", "unlabelled"], cursor: "812", hasMore: false });
    expect(Object.fromEntries(requests[0]?.url.searchParams ?? [])).toEqual({ startHistoryId: "800", historyTypes: "messageAdded", maxResults: "500" });
  });

  it("keeps the server-side filter for one label in labelIds", async () => {
    const { reader, requests } = createReader(() => ({ status: 200, body: { historyId: "600", history: [{ id: "601", messagesAdded: [{ message: { id: "a", labelIds: ["Label_7"] } }] }] } }), {
      labelIds: ["Label_7"],
    });
    await expect(reader.listChanges("599", { signal })).resolves.toEqual({ status: "ok", messageIds: ["a"], cursor: "600", hasMore: false });
    expect(requests[0]?.url.searchParams.get("labelId")).toBe("Label_7");
  });

  it("lists the messages received since a time under every label, spam included, each once", async () => {
    const { reader, requests } = createReader(
      (url) => {
        if (url.searchParams.get("labelIds") === "SPAM") return { status: 200, body: { messages: [{ id: "s2", threadId: "t" }, { id: "s1", threadId: "t" }, { id: "both", threadId: "t" }] } };
        return { status: 200, body: { messages: [{ id: "i2", threadId: "t" }, { id: "both", threadId: "t" }] } };
      },
      { labelIds: ["INBOX", "SPAM"] },
    );
    await expect(reader.listReceivedSince?.(new Date(0), { signal })).resolves.toEqual({ status: "ok", messageIds: ["both", "i2", "s1", "s2"], hasMore: false });
    expect(requests.map((request) => Object.fromEntries(request.url.searchParams))).toEqual([
      { q: "after:0", labelIds: "INBOX", maxResults: "500" },
      { q: "after:0", labelIds: "SPAM", maxResults: "500", includeSpamTrash: "true" },
    ]);
  });

  it("refuses both labelId and labelIds, and an empty labelIds", () => {
    const getAccessToken = () => Promise.resolve(ok("t"));
    expect(() => gmailReader({ getAccessToken, labelId: "INBOX", labelIds: ["SPAM"] })).toThrow(/labelId and labelIds/);
    expect(() => gmailReader({ getAccessToken, labelIds: [] })).toThrow(/labelIds/);
    expect(() => gmailReader({ getAccessToken, labelIds: ["INBOX", ""] })).toThrow(/labelIds/);
  });

  it("goes on from the last record read when several labels hit the page limit", async () => {
    let page = 0;
    const { reader, requests } = createReader(
      () => {
        page += 1;
        return { status: 200, body: { historyId: "990", nextPageToken: `p${String(page + 1)}`, history: [{ id: String(900 + page), messagesAdded: [{ message: { id: `m${String(page)}`, labelIds: ["SPAM"] } }] }] } };
      },
      { labelIds: ["INBOX", "SPAM"] },
    );
    const outcome = await reader.listChanges("900", { signal });
    expect(outcome).toMatchObject({ status: "ok", cursor: String(900 + GMAIL_HISTORY_MAX_PAGES), hasMore: true });
    expect(requests).toHaveLength(GMAIL_HISTORY_MAX_PAGES);
  });

  it("stops at the page limit and goes on from the last record read", async () => {
    let page = 0;
    const { reader, requests } = createReader(() => {
      page += 1;
      return { status: 200, body: { historyId: "900", nextPageToken: `p${String(page + 1)}`, history: [{ id: String(700 + page), messagesAdded: [{ message: { id: `m${String(page)}` } }] }] } };
    });
    const outcome = await reader.listChanges("700", { signal });
    expect(requests).toHaveLength(GMAIL_HISTORY_MAX_PAGES);
    expect(outcome).toEqual({ status: "ok", messageIds: Array.from({ length: GMAIL_HISTORY_MAX_PAGES }, (_, index) => `m${String(index + 1)}`), cursor: String(700 + GMAIL_HISTORY_MAX_PAGES), hasMore: true });
  });

  it("lists the label's messages received since a time, oldest first, across pages", async () => {
    const { reader, requests } = createReader((url) => {
      if (url.searchParams.get("pageToken") === null) return { status: 200, body: { messages: [{ id: "c", threadId: "t" }, { id: "b", threadId: "t" }], nextPageToken: "p2" } };
      return { status: 200, body: { messages: [{ id: "a", threadId: "t" }] } };
    });
    await expect(reader.listReceivedSince?.(new Date("2026-12-01T10:00:00.900Z"), { signal })).resolves.toEqual({ status: "ok", messageIds: ["a", "b", "c"], hasMore: false });
    expect(requests[0]?.url.pathname).toBe("/gmail/v1/users/me/messages");
    expect(Object.fromEntries(requests[0]?.url.searchParams ?? [])).toEqual({ q: "after:1796119200", labelIds: "INBOX", maxResults: "500" });
    expect(requests[1]?.url.searchParams.get("pageToken")).toBe("p2");
  });

  it("lists nothing for an empty answer and stops at the page limit with the newest messages", async () => {
    const empty = createReader(() => ({ status: 200, body: { resultSizeEstimate: 0 } }), { labelId: "Label_7" });
    await expect(empty.reader.listReceivedSince?.(new Date(0), { signal })).resolves.toEqual({ status: "ok", messageIds: [], hasMore: false });
    expect(empty.requests[0]?.url.searchParams.get("labelIds")).toBe("Label_7");
    let page = 0;
    const { reader, requests } = createReader(() => {
      page += 1;
      return { status: 200, body: { messages: [{ id: `m${String(page)}`, threadId: "t" }], nextPageToken: `p${String(page + 1)}` } };
    });
    const outcome = await reader.listReceivedSince?.(new Date(0), { signal });
    expect(requests).toHaveLength(GMAIL_HISTORY_MAX_PAGES);
    expect(outcome).toEqual({ status: "ok", messageIds: Array.from({ length: GMAIL_HISTORY_MAX_PAGES }, (_, index) => `m${String(GMAIL_HISTORY_MAX_PAGES - index)}`), hasMore: true });
  });

  it("answers a failed list by time as a read failure", async () => {
    const { reader } = createReader(() => ({ status: 503, body: { error: { code: 503 } } }));
    await expect(reader.listReceivedSince?.(new Date(0), { signal })).resolves.toEqual({ status: "unavailable", httpStatus: 503 });
  });

  it("answers an expired history point on a 404", async () => {
    const { reader } = createReader(() => ({ status: 404, body: { error: { code: 404 } } }));
    await expect(reader.listChanges("1", { signal })).resolves.toEqual({ status: "cursor_expired" });
  });

  it("reads a message's headers, sender and plain text", async () => {
    const { reader, requests } = createReader(() => ({
      status: 200,
      body: {
        id: "r1",
        threadId: "t1",
        internalDate: "1797415200000",
        payload: {
          mimeType: "multipart/alternative",
          headers: [
            { name: "From", value: "Bob <Bob@Example.org>" },
            { name: "Subject", value: "Re: Quick question" },
            { name: "Received", value: "one" },
            { name: "Received", value: "two" },
            { name: "Content-Type", value: 'multipart/alternative; boundary="x"' },
          ],
          parts: [
            { mimeType: "text/plain", headers: [{ name: "Content-Type", value: "text/plain; charset=UTF-8" }], body: { data: b64("Grüße, yes.\r\n> quoted") } },
            { mimeType: "text/html", headers: [], body: { data: b64("<p>ignored</p>") } },
          ],
        },
      },
    }));
    await expect(reader.getMessage("r1", { signal })).resolves.toEqual({
      status: "ok",
      message: {
        id: "r1",
        threadId: "t1",
        receivedAt: new Date(1797415200000),
        headers: { from: ["Bob <Bob@Example.org>"], subject: ["Re: Quick question"], received: ["one", "two"], "content-type": ['multipart/alternative; boundary="x"'] },
        fromAddress: "bob@example.org",
        subject: "Re: Quick question",
        text: "Grüße, yes.\r\n> quoted",
        contentType: 'multipart/alternative; boundary="x"',
      },
    });
    expect(requests[0]?.url.href).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/r1?format=full");
  });

  it("reads an HTML-only message as text, by its charset", async () => {
    const latin1 = Buffer.from("<p>Caf\xe9</p>", "latin1").toString("base64url");
    const { reader } = createReader(() => ({
      status: 200,
      body: { id: "r2", threadId: "t2", internalDate: "1", payload: { mimeType: "text/html", headers: [{ name: "Content-Type", value: 'text/html; charset="ISO-8859-1"' }], body: { data: latin1 } } },
    }));
    const outcome = await reader.getMessage("r2", { signal });
    expect(outcome.status === "ok" ? [outcome.message.text, outcome.message.fromAddress, outcome.message.contentType] : null).toEqual(["Café", null, 'text/html; charset="ISO-8859-1"']);
  });

  it("reads an unknown charset as UTF-8 and a sender that is not one address as null", async () => {
    const { reader } = createReader(() => ({
      status: 200,
      body: {
        id: "r3",
        threadId: "t3",
        internalDate: "1",
        payload: { mimeType: "text/plain", headers: [{ name: "From", value: "a@b, c@d" }, { name: "Content-Type", value: "text/plain; charset=x-nothing" }], body: { data: b64("ok ✓") } },
      },
    }));
    const outcome = await reader.getMessage("r3", { signal });
    expect(outcome.status === "ok" ? [outcome.message.text, outcome.message.fromAddress] : null).toEqual(["ok ✓", null]);
  });

  it("answers gone for a message deleted since it was listed", async () => {
    const { reader } = createReader(() => ({ status: 404, body: {} }));
    await expect(reader.getMessage("gone", { signal })).resolves.toEqual({ status: "gone" });
  });

  it("refuses on a missing scope and waits on a rate limit or an outage", async () => {
    const scope = createReader(() => ({ status: 403, body: { error: { code: 403, message: "Insufficient Permission", errors: [{ reason: "insufficientPermissions" }] } } })).reader;
    const rate = createReader(() => ({ status: 403, body: { error: { code: 403, message: "Rate", errors: [{ reason: "userRateLimitExceeded" }] } } })).reader;
    const busy = createReader(() => ({ status: 429, body: {}, headers: { "Retry-After": "30" } })).reader;
    const down = createReader(() => ({ status: 503, body: {} })).reader;
    await expect(scope.getCursor({ signal })).resolves.toEqual({ status: "refused", httpStatus: 403 });
    await expect(rate.getCursor({ signal })).resolves.toEqual({ status: "unavailable", httpStatus: 403 });
    await expect(busy.getCursor({ signal })).resolves.toEqual({ status: "unavailable", httpStatus: 429, retryAfterSeconds: 30 });
    await expect(down.getMessage("x", { signal })).resolves.toEqual({ status: "unavailable", httpStatus: 503 });
  });

  it("reads an answer of the wrong shape as unavailable", async () => {
    const { reader } = createReader(() => ({ status: 200, body: { nothing: true } }));
    await expect(reader.getCursor({ signal })).resolves.toEqual({ status: "unavailable", httpStatus: 200 });
  });

  it("refreshes a rejected token once and refuses without a token", async () => {
    const tokens: string[] = [];
    const fake = createFetch(() => ({ status: 200, body: { historyId: "1" } }));
    let calls = 0;
    const rejecting: typeof fetch = (url, init) => {
      calls += 1;
      tokens.push(new Headers(init?.headers).get("authorization") ?? "");
      return calls === 1 ? Promise.resolve(new Response("{}", { status: 401 })) : fake.fetch(url, init);
    };
    const reader = gmailReader({ getAccessToken: () => Promise.resolve(ok("old")), replaceRejectedToken: () => Promise.resolve(ok("new")), fetch: rejecting });
    await expect(reader.getCursor({ signal })).resolves.toEqual({ status: "ok", cursor: "1" });
    expect(tokens).toEqual(["Bearer old", "Bearer new"]);
    const none = gmailReader({ getAccessToken: () => Promise.resolve({ ok: false, error: "connections.not_connected" }), fetch: fake.fetch });
    const healing = gmailReader({ getAccessToken: () => Promise.resolve({ ok: false, error: "connections.refresh_failed" }), fetch: fake.fetch });
    await expect(none.getCursor({ signal })).resolves.toEqual({ status: "refused" });
    await expect(healing.getCursor({ signal })).resolves.toEqual({ status: "unavailable" });
  });
});
