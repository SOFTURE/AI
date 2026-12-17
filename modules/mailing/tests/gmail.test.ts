// The Gmail API adapter: the upload it sends, the token callbacks, and how it reads each answer.
import { getEntityRefId, gmail, type GmailOptions, type GmailTokenResult, type ProviderMessage } from "@softure-ai/mailing";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

const MESSAGE: ProviderMessage = {
  from: "Example <sender@example.com>",
  to: "ada@example.org",
  replyTo: "support@example.com",
  subject: "Your weekly summary",
  text: "Hello Ada",
  html: null,
  headers: { "List-Unsubscribe": "<https://example.com/u>" },
  idempotencyKey: "summary:42",
  attachments: [{ filename: "report.csv", contentType: "text/csv", content: new TextEncoder().encode("a,b") }],
};

interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly headers?: Record<string, string>;
}

interface Request {
  readonly url: string;
  readonly init: RequestInit;
}

/** A fetch that answers each request with the next answer (the last one repeats). */
function createFetch(...answers: Answer[]) {
  const requests: Request[] = [];
  const fetchImpl: typeof fetch = (url, init) => {
    requests.push({ url: url instanceof URL ? url.href : typeof url === "string" ? url : url.url, init: init ?? {} });
    const answer = answers[Math.min(requests.length - 1, answers.length - 1)] ?? { status: 500, body: null };
    return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json", ...answer.headers } }));
  };
  return { fetch: fetchImpl, requests };
}

const ok = (accessToken: string): GmailTokenResult => ({ ok: true, value: { accessToken } });
const failed = (error: string): GmailTokenResult => ({ ok: false, error });
const signal = new AbortController().signal;

function gmailError(status: number, reason: string, message = "Error") {
  return { status, body: { error: { code: status, message, errors: [{ reason, domain: "usageLimits", message }] } } };
}

function send(options: Partial<GmailOptions> & Pick<GmailOptions, "fetch">) {
  return gmail({ getAccessToken: () => Promise.resolve(ok("token-1")), ...options }).send(MESSAGE, { signal });
}

describe("gmail()", () => {
  let log: MockInstance<typeof console.error>;

  beforeEach(() => {
    log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    log.mockRestore();
  });

  it("uploads the MIME message as the token's account and answers Gmail's id", async () => {
    const { fetch, requests } = createFetch({ status: 200, body: { id: "18c0ffee", threadId: "18c0ffee", labelIds: ["SENT"] } });
    await expect(send({ fetch })).resolves.toEqual({ status: "sent", id: "18c0ffee", threadId: "18c0ffee" });

    const [request] = requests;
    expect(request?.url).toBe("https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media");
    expect(request?.init.method).toBe("POST");
    expect(request?.init.signal).toBe(signal);
    expect(request?.init.headers).toEqual({ Authorization: "Bearer token-1", "Content-Type": "message/rfc822" });
    const body = request?.init.body;
    const raw = typeof body === "string" ? body : "";
    expect(raw).toContain("To: ada@example.org\r\n");
    expect(raw).toContain("Reply-To: support@example.com\r\n");
    expect(raw).toContain("List-Unsubscribe: <https://example.com/u>\r\n");
    expect(raw).toContain('filename="report.csv"');
    // Gmail replaces Message-ID; this header survives, so a lost send can be found by it.
    expect(raw).toContain(`X-Entity-Ref-ID: ${getEntityRefId("summary:42")}\r\n`);
  });

  it("sends as another mailbox when userId is set", async () => {
    const { fetch, requests } = createFetch({ status: 200, body: { id: "1" } });
    await gmail({ getAccessToken: () => Promise.resolve(ok("t")), userId: "sales@example.com", fetch }).send(MESSAGE, { signal });
    expect(requests[0]?.url).toContain("/users/sales%40example.com/messages/send");
  });

  it("refreshes once after a 401 and retries with the new token", async () => {
    const { fetch, requests } = createFetch(gmailError(401, "authError"), { status: 200, body: { id: "2" } });
    const replaceRejectedToken = vi.fn((rejected: string) => Promise.resolve(ok(`${rejected}-new`)));
    await expect(send({ fetch, replaceRejectedToken })).resolves.toEqual({ status: "sent", id: "2" });
    expect(replaceRejectedToken).toHaveBeenCalledWith("token-1");
    expect(requests.map((request) => (request.init.headers as Record<string, string>).Authorization)).toEqual(["Bearer token-1", "Bearer token-1-new"]);
  });

  it("is refused after a second 401, after a 401 without a refresh callback, and when the refresh gives the same token", async () => {
    const replaceRejectedToken = (rejected: string) => Promise.resolve(ok(`${rejected}-new`));
    await expect(send({ ...createFetch(gmailError(401, "authError")), replaceRejectedToken })).resolves.toEqual({ status: "refused", httpStatus: 401 });
    await expect(send(createFetch(gmailError(401, "authError")))).resolves.toEqual({ status: "refused", httpStatus: 401 });
    const same = createFetch(gmailError(401, "authError"));
    await expect(send({ ...same, replaceRejectedToken: () => Promise.resolve(ok("token-1")) })).resolves.toEqual({ status: "refused", httpStatus: 401 });
    expect(same.requests).toHaveLength(1);
  });

  it("is refused when the connection needs reconnecting, and sends nothing", async () => {
    const { fetch, requests } = createFetch({ status: 200, body: { id: "x" } });
    await expect(send({ fetch, getAccessToken: () => Promise.resolve(failed("connections.reconnect_required")) })).resolves.toEqual({ status: "refused" });
    await expect(send({ fetch, getAccessToken: () => Promise.resolve(failed("connections.not_connected")) })).resolves.toEqual({ status: "refused" });
    expect(requests).toEqual([]);
    expect(log).toHaveBeenCalledWith("mailing: gmail has no access token (connections.reconnect_required)");
  });

  it("is unavailable while a refresh fails for now or runs elsewhere", async () => {
    const { fetch } = createFetch({ status: 200, body: { id: "x" } });
    await expect(send({ fetch, getAccessToken: () => Promise.resolve(failed("connections.refresh_failed")) })).resolves.toEqual({ status: "unavailable" });
    await expect(send({ fetch, getAccessToken: () => Promise.resolve(failed("connections.refresh_in_progress")) })).resolves.toEqual({ status: "unavailable" });
    const failedRefresh = createFetch(gmailError(401, "authError"));
    await expect(send({ ...failedRefresh, replaceRejectedToken: () => Promise.resolve(failed("connections.reconnect_required")) })).resolves.toEqual({ status: "refused" });
  });

  it.each([
    [gmailError(403, "insufficientPermissions"), { status: "refused", httpStatus: 403 }],
    [gmailError(403, "dailyLimitExceeded"), { status: "quota_exceeded", httpStatus: 403 }],
    [gmailError(403, "userRateLimitExceeded"), { status: "unavailable", httpStatus: 403 }],
    [gmailError(403, "rateLimitExceeded"), { status: "unavailable", httpStatus: 403 }],
    [gmailError(400, "invalidArgument", "Invalid To header"), { status: "rejected", httpStatus: 400 }],
    [gmailError(500, "backendError"), { status: "unavailable", httpStatus: 500 }],
    [{ status: 429, body: null, headers: { "Retry-After": "30" } }, { status: "unavailable", httpStatus: 429, retryAfterSeconds: 30 }],
    [{ status: 429, body: null, headers: { "Retry-After": "7200" } }, { status: "quota_exceeded", httpStatus: 429, retryAfterSeconds: 7200 }],
    [{ status: 200, body: {} }, { status: "unavailable", httpStatus: 200 }],
  ] as const)("reads %j as %j", async (answer, outcome) => {
    await expect(send(createFetch(answer))).resolves.toEqual(outcome);
  });

  it("reads the daily sending limit from the retry time in a 429's message", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-16T12:00:00Z"), toFake: ["Date"] });
    try {
      const daily = gmailError(429, "rateLimitExceeded", "User-rate limit exceeded.  Retry after 2026-12-17T08:00:00.000Z (Mail sending)");
      await expect(send(createFetch(daily))).resolves.toEqual({ status: "quota_exceeded", httpStatus: 429, retryAfterSeconds: 72_000 });
      const burst = gmailError(429, "rateLimitExceeded", "User-rate limit exceeded.  Retry after 2026-12-16T12:00:20Z");
      await expect(send(createFetch(burst))).resolves.toEqual({ status: "unavailable", httpStatus: 429, retryAfterSeconds: 20 });
    } finally {
      vi.useRealTimers();
    }
  });

  describe("threads and reading sent mail", () => {
    const API = "https://gmail.googleapis.com/gmail/v1/users/me/";

    it("sends a mail with a threadId into that thread through the JSON endpoint", async () => {
      const { fetch, requests } = createFetch({ status: 200, body: { id: "m2", threadId: "t1" } });
      const provider = gmail({ getAccessToken: () => Promise.resolve(ok("token-1")), fetch });
      await expect(provider.send({ ...MESSAGE, attachments: undefined, threadId: "t1" }, { signal })).resolves.toEqual({ status: "sent", id: "m2", threadId: "t1" });
      expect(requests[0]?.url).toBe(`${API}messages/send`);
      const body = JSON.parse(requests[0]?.init.body as string) as { raw: string; threadId: string };
      expect(body.threadId).toBe("t1");
      expect(Buffer.from(body.raw, "base64url").toString("utf8")).toContain("Subject: Your weekly summary\r\n");
      expect(new Headers(requests[0]?.init.headers).get("content-type")).toBe("application/json");
    });

    it("reads the Message-ID Gmail gave the mail when readSent is on", async () => {
      const { fetch, requests } = createFetch(
        { status: 200, body: { id: "m1", threadId: "t1" } },
        { status: 200, body: { id: "m1", threadId: "t1", payload: { headers: [{ name: "Message-Id", value: "<CAG123@mail.gmail.com>" }] } } },
      );
      await expect(send({ fetch, readSent: true })).resolves.toEqual({ status: "sent", id: "m1", threadId: "t1", messageId: "CAG123@mail.gmail.com" });
      expect(requests[1]?.url).toBe(`${API}messages/m1?format=metadata&metadataHeaders=Message-ID&metadataHeaders=X-Entity-Ref-ID`);
    });

    it("keeps the send as sent when the read back fails", async () => {
      const { fetch } = createFetch({ status: 200, body: { id: "m1", threadId: "t1" } }, { status: 403, body: { error: { code: 403 } } });
      await expect(send({ fetch, readSent: true })).resolves.toEqual({ status: "sent", id: "m1", threadId: "t1" });
    });

    it("has no findSent without readSent", () => {
      expect("findSent" in gmail({ getAccessToken: () => Promise.resolve(ok("token-1")) })).toBe(false);
    });

    it("finds a sent mail by the X-Entity-Ref-ID of its idempotency key", async () => {
      const wanted = getEntityRefId("summary:42");
      const { fetch, requests } = createFetch(
        { status: 200, body: { messages: [{ id: "a", threadId: "ta" }, { id: "b", threadId: "tb" }] } },
        { status: 200, body: { id: "a", threadId: "ta", payload: { headers: [{ name: "X-Entity-Ref-ID", value: "other" }] } } },
        { status: 200, body: { id: "b", threadId: "tb", payload: { headers: [{ name: "Message-ID", value: "<g@mail.gmail.com>" }, { name: "X-Entity-Ref-ID", value: wanted }] } } },
      );
      const provider = gmail({ getAccessToken: () => Promise.resolve(ok("token-1")), fetch, readSent: true });
      const lookup = { idempotencyKey: "summary:42", to: "ada@example.org", sentAfter: new Date("2026-12-17T08:00:00Z") };
      await expect(provider.findSent?.(lookup, { signal })).resolves.toEqual({ status: "found", id: "b", threadId: "tb", messageId: "g@mail.gmail.com" });
      expect(new URL(requests[0]?.url ?? "").searchParams.get("q")).toBe("in:sent to:ada@example.org after:1797494340");
    });

    it("answers none when no sent mail matches and unknown when the folder cannot be read", async () => {
      const lookup = { idempotencyKey: "summary:42", to: "ada@example.org", sentAfter: new Date("2026-12-17T08:00:00Z") };
      const empty = createFetch({ status: 200, body: {} });
      await expect(gmail({ getAccessToken: () => Promise.resolve(ok("t")), fetch: empty.fetch, readSent: true }).findSent?.(lookup, { signal })).resolves.toEqual({ status: "none" });
      const refused = createFetch({ status: 403, body: { error: { code: 403 } } });
      await expect(gmail({ getAccessToken: () => Promise.resolve(ok("t")), fetch: refused.fetch, readSent: true }).findSent?.(lookup, { signal })).resolves.toEqual({ status: "unknown" });
    });
  });
});
