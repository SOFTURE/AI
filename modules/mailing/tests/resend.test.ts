// The Resend adapter: the request it sends and how it reads each answer.
import { readRetryAfter, resend, RESEND_ENDPOINT, RESEND_USER_AGENT, type ProviderMessage } from "@softure-ai/mailing";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

const MESSAGE: ProviderMessage = {
  from: "Example <hello@mail.example.com>",
  to: "ada@example.org",
  replyTo: "support@example.com",
  subject: "Your weekly summary",
  text: "Hello Ada",
  html: "<p>Hello Ada</p>",
  headers: { "List-Unsubscribe": "<https://example.com/u>" },
  idempotencyKey: "summary:42",
};

interface Request {
  readonly url: string;
  readonly init: RequestInit;
}

/** The JSON body a request carried. */
function readBody(request: Request | undefined): unknown {
  const body = request?.init.body;
  return typeof body === "string" ? JSON.parse(body) : undefined;
}

/**
 * A fetch that records requests and answers `status` with `body` (and extra response headers). Like Resend, it answers
 * 403 to a request without a User-Agent, so a client that sends none fails on Node too.
 */
function createFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const requests: Request[] = [];
  const fetchImpl: typeof fetch = (url, init) => {
    requests.push({ url: url instanceof URL ? url.href : typeof url === "string" ? url : url.url, init: init ?? {} });
    if ((new Headers(init?.headers).get("user-agent") ?? "").trim() === "") {
      return Promise.resolve(new Response(JSON.stringify({ name: "missing_user_agent" }), { status: 403 }));
    }
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return Promise.resolve(new Response(text, { status, headers: { "Content-Type": "application/json", ...headers } }));
  };
  return { fetch: fetchImpl, requests };
}

const signal = new AbortController().signal;

describe("resend()", () => {
  let log: MockInstance<typeof console.error>;

  beforeEach(() => {
    log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    log.mockRestore();
    vi.unstubAllEnvs();
  });

  it("posts the mail to Resend's API with the key, the idempotency key and Resend's field names", async () => {
    const { fetch, requests } = createFetch(200, { id: "re_1" });
    await expect(resend({ apiKey: "re_key", fetch }).send(MESSAGE, { signal })).resolves.toEqual({ status: "sent", id: "re_1" });

    expect(requests).toHaveLength(1);
    const [request] = requests;
    expect(request?.url).toBe(RESEND_ENDPOINT);
    expect(request?.init.method).toBe("POST");
    expect(request?.init.signal).toBe(signal);
    expect(request?.init.headers).toEqual({
      Authorization: "Bearer re_key",
      "Content-Type": "application/json",
      "Idempotency-Key": "summary:42",
      "User-Agent": "softure-ai-mailing",
    });
    expect(readBody(request)).toEqual({
      from: "Example <hello@mail.example.com>",
      to: ["ada@example.org"],
      subject: "Your weekly summary",
      text: "Hello Ada",
      html: "<p>Hello Ada</p>",
      reply_to: "support@example.com",
      headers: { "List-Unsubscribe": "<https://example.com/u>" },
    });
  });

  it("sends the User-Agent Resend requires: softure-ai-mailing, or the option's", async () => {
    const { fetch, requests } = createFetch(200, { id: "re_1" });
    await expect(resend({ apiKey: "re_key", fetch, userAgent: " vault-app/1.0 " }).send(MESSAGE, { signal })).resolves.toEqual({ status: "sent", id: "re_1" });
    await expect(resend({ apiKey: "re_key", fetch, userAgent: "" }).send(MESSAGE, { signal })).resolves.toEqual({ status: "sent", id: "re_1" });
    expect(requests.map((request) => new Headers(request.init.headers).get("user-agent"))).toEqual(["vault-app/1.0", RESEND_USER_AGENT]);
    expect(RESEND_USER_AGENT).toBe("softure-ai-mailing");
  });

  it("leaves out what the mail does not have", async () => {
    const { fetch, requests } = createFetch(200, { id: "re_2" });
    await resend({ apiKey: "re_key", fetch, endpoint: "https://mail-proxy.example.com/emails" }).send(
      { ...MESSAGE, replyTo: null, html: null, headers: {}, idempotencyKey: null },
      { signal },
    );
    expect(requests[0]?.url).toBe("https://mail-proxy.example.com/emails");
    expect(requests[0]?.init.headers).toEqual({ Authorization: "Bearer re_key", "Content-Type": "application/json", "User-Agent": "softure-ai-mailing" });
    expect(readBody(requests[0])).toEqual({ from: MESSAGE.from, to: [MESSAGE.to], subject: MESSAGE.subject, text: MESSAGE.text });
  });

  it("reads RESEND_API_KEY on every send", async () => {
    const { fetch, requests } = createFetch(200, { id: "re_3" });
    const provider = resend({ fetch });
    vi.stubEnv("RESEND_API_KEY", "re_first");
    await provider.send(MESSAGE, { signal });
    vi.stubEnv("RESEND_API_KEY", "re_second");
    await provider.send(MESSAGE, { signal });
    expect(requests.map((request) => (request.init.headers as Record<string, string>).Authorization)).toEqual(["Bearer re_first", "Bearer re_second"]);
  });

  it("answers unavailable without a key and says which variable to set", async () => {
    const { fetch, requests } = createFetch(200, { id: "never" });
    vi.stubEnv("RESEND_API_KEY", " ");
    await expect(resend({ fetch }).send(MESSAGE, { signal })).resolves.toEqual({ status: "unavailable" });
    expect(requests).toEqual([]);
    expect(log).toHaveBeenCalledWith("mailing: resend has no API key; set RESEND_API_KEY or pass resend({ apiKey })");
  });

  it.each([
    [400, { name: "validation_error", message: "Invalid `to` field: ada@example.org" }, "rejected"],
    [401, { name: "missing_api_key" }, "refused"],
    [403, { name: "invalid_api_key" }, "refused"],
    [403, { name: "validation_error", message: "You can only send testing emails to ada@example.org" }, "refused"],
    [429, { name: "daily_quota_exceeded" }, "quota_exceeded"],
    [429, { name: "monthly_quota_exceeded" }, "quota_exceeded"],
    [429, "", "quota_exceeded"],
    [409, { name: "invalid_idempotent_request" }, "rejected"],
    [422, { name: "validation_error" }, "rejected"],
    [409, { name: "concurrent_idempotent_requests" }, "unavailable"],
    [408, "", "unavailable"],
    [429, { name: "rate_limit_exceeded" }, "unavailable"],
    [500, { name: "internal_server_error" }, "unavailable"],
    [503, "<html>down</html>", "unavailable"],
  ])("maps %i %j to %s", async (status, body, outcome) => {
    const { fetch } = createFetch(status, body);
    await expect(resend({ apiKey: "re_key", fetch }).send(MESSAGE, { signal })).resolves.toEqual({ status: outcome, httpStatus: status });
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ["no id", {}],
    ["an empty id", { id: "" }],
    ["a body that is not JSON", "ok"],
  ])("answers unavailable for a success with %s", async (_case, body) => {
    const { fetch } = createFetch(200, body);
    await expect(resend({ apiKey: "re_key", fetch }).send(MESSAGE, { signal })).resolves.toEqual({ status: "unavailable", httpStatus: 200 });
  });

  it.each([
    [429, { name: "rate_limit_exceeded" }, "unavailable", "2"],
    [429, { name: "daily_quota_exceeded" }, "quota_exceeded", " 3600 "],
    [503, "", "unavailable", "0"],
  ])("passes %i %j on as %s with the Retry-After seconds %j", async (status, body, outcome, header) => {
    const { fetch } = createFetch(status, body, { "Retry-After": header });
    await expect(resend({ apiKey: "re_key", fetch }).send(MESSAGE, { signal })).resolves.toEqual({
      status: outcome,
      httpStatus: status,
      retryAfterSeconds: Number(header),
    });
  });

  it("drops a malformed Retry-After", async () => {
    const { fetch } = createFetch(503, "", { "Retry-After": "soon" });
    await expect(resend({ apiKey: "re_key", fetch }).send(MESSAGE, { signal })).resolves.toEqual({ status: "unavailable", httpStatus: 503 });
  });

  it("lets a network failure through for sendMail to turn into unavailable", async () => {
    const fetch = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
    await expect(resend({ apiKey: "re_key", fetch }).send(MESSAGE, { signal })).rejects.toThrow("fetch failed");
  });
});

describe("readRetryAfter", () => {
  const now = Date.parse("2026-10-03T08:00:00Z");

  it.each([
    ["120", 120],
    ["0", 0],
    [" 7 ", 7],
    ["Sat, 03 Oct 2026 08:01:30 GMT", 90],
    ["Sat, 03 Oct 2026 08:00:00 GMT", 0],
    ["Sat, 03 Oct 2026 07:00:00 GMT", 0],
  ])("reads %j as %i seconds", (header, seconds) => {
    expect(readRetryAfter(header, now)).toBe(seconds);
  });

  it.each([[null], [""], ["-5"], ["1.5"], ["soon"], ["12345678901"]])("reads %j as no value", (header) => {
    expect(readRetryAfter(header, now)).toBeNull();
  });
});
