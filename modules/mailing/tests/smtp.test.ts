// smtp(): the exchange against a local SMTP server, the reply mapping, and what reaches the log.
import type { ProviderMessage } from "@softure-ai/mailing";
import { dotStuff, parseReply, readSmtpOutcome, smtp, type SmtpOptions } from "@softure-ai/mailing/smtp";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { startSmtpServer, type SmtpServerOptions, type SmtpTestServer } from "./smtp-server.js";

const MESSAGE: ProviderMessage = {
  from: "Example <sender@example.com>",
  to: "ada@example.org",
  replyTo: "support@example.com",
  subject: "Your weekly summary",
  text: "Hello Ada\n.a line that starts with a dot",
  html: "<p>Hello Ada</p>",
  headers: { "List-Unsubscribe": "<https://example.com/u>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  idempotencyKey: "summary:42",
  attachments: [{ filename: "report.csv", contentType: "text/csv", content: new TextEncoder().encode("a,b\n1,2\n") }],
};

const CREDENTIALS = { user: "sender@example.com", password: "app-password" };

describe("smtp()", () => {
  let server: SmtpTestServer | undefined;
  let log: MockInstance<typeof console.error>;

  beforeEach(() => {
    log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    log.mockRestore();
    vi.unstubAllEnvs();
  });

  async function send(serverOptions: SmtpServerOptions, providerOptions: Partial<SmtpOptions> = {}, message: ProviderMessage = MESSAGE) {
    server = await startSmtpServer(serverOptions);
    const provider = smtp({ host: "localhost", port: server.port, ca: server.ca, preferIpv4: true, connectionTimeoutMs: 2000, ...CREDENTIALS, ...providerOptions });
    return provider.send(message, { signal: new AbortController().signal });
  }

  it("sends over STARTTLS with AUTH PLAIN: envelope, headers, body and attachment", async () => {
    const outcome = await send({ mode: "starttls" });
    expect(outcome).toMatchObject({ status: "sent" });
    const id = outcome.status === "sent" ? outcome.id : "";
    expect(id).toMatch(/^[0-9a-f]{32}@example\.com$/);

    const [mail] = server?.received ?? [];
    expect(mail).toMatchObject({ mailFrom: "sender@example.com", rcptTo: "ada@example.org", tls: true, user: "sender@example.com" });
    const data = mail?.data ?? "";
    expect(data).toContain(`Message-ID: <${id}>\r\n`);
    expect(data).toContain("From: Example <sender@example.com>\r\n");
    expect(data).toContain("Reply-To: support@example.com\r\n");
    expect(data).toContain("List-Unsubscribe: <https://example.com/u>\r\n");
    expect(data).toContain("\r\n.a line that starts with a dot\r\n");
    expect(data).toContain('filename="report.csv"');
    expect(data).toContain(Buffer.from("a,b\n1,2\n").toString("base64"));
    // The password went only over TLS: the plain part of the session ends with STARTTLS.
    expect(server?.commands.slice(0, 2)).toEqual(["EHLO localhost", "STARTTLS"]);
    expect(log).not.toHaveBeenCalled();
  });

  it("sends over implicit TLS with AUTH LOGIN when PLAIN is not offered", async () => {
    await expect(send({ mode: "implicit", authMechanisms: "LOGIN" }, { tls: "implicit" })).resolves.toMatchObject({ status: "sent" });
    expect(server?.received[0]).toMatchObject({ tls: true, user: "sender@example.com" });
    expect(server?.commands).toContain("AUTH LOGIN");
  });

  it("reads the credentials from SMTP_USER and SMTP_PASSWORD on every send", async () => {
    vi.stubEnv("SMTP_USER", "sender@example.com");
    vi.stubEnv("SMTP_PASSWORD", "app-password");
    server = await startSmtpServer({ mode: "starttls" });
    const provider = smtp({ host: "localhost", port: server.port, ca: server.ca, preferIpv4: true });
    await expect(provider.send(MESSAGE, { signal: new AbortController().signal })).resolves.toMatchObject({ status: "sent" });
  });

  it("is unavailable without a password, naming the variable and connecting nowhere", async () => {
    vi.stubEnv("SMTP_PASSWORD", "");
    const provider = smtp({ host: "localhost", port: 1, user: "sender@example.com" });
    await expect(provider.send(MESSAGE, { signal: new AbortController().signal })).resolves.toEqual({ status: "unavailable" });
    expect(log).toHaveBeenCalledWith("mailing: smtp has no credentials; set SMTP_PASSWORD or pass smtp({ user, password })");
  });

  it("never sends the password to a server that does not offer STARTTLS", async () => {
    await expect(send({ mode: "plain-only" })).resolves.toEqual({ status: "unavailable" });
    expect(server?.commands).toEqual(["EHLO localhost"]);
    expect(log).toHaveBeenCalledWith("mailing: smtp server offers no STARTTLS at starttls");
  });

  it("refuses a certificate it does not trust", async () => {
    await expect(send({ mode: "implicit" }, { tls: "implicit", ca: [] })).resolves.toEqual({ status: "unavailable" });
    expect(server?.received).toEqual([]);
  });

  it.each([
    ["auth", "535 5.7.8 Username and Password not accepted", "refused"],
    ["rcpt", "550 5.4.5 Daily user sending limit exceeded", "quota_exceeded"],
    ["message", "550 5.4.5 Daily user sending limit exceeded", "quota_exceeded"],
    ["rcpt", "550 5.1.1 The email account that you tried to reach does not exist", "rejected"],
    ["message", "552 5.3.4 Message too big", "rejected"],
    ["mail", "553 5.7.1 Sender not allowed", "refused"],
    ["greeting", "554 5.7.1 Service unavailable; client host blocked", "refused"],
    ["greeting", "421 4.7.0 Try again later, closing connection", "unavailable"],
    ["rcpt", "450 4.2.1 The user you are trying to contact is receiving mail too quickly", "unavailable"],
    ["data", "451 4.3.0 Temporary failure", "unavailable"],
  ] as const)("maps a %s reply %s to %s and logs only its codes", async (stage, reply, status) => {
    await expect(send({ mode: "starttls", replies: { [stage]: reply } })).resolves.toEqual({ status });
    const [code = "", enhanced = ""] = reply.split(" ");
    expect(log).toHaveBeenCalledWith(`mailing: smtp answered ${code} ${enhanced} at ${stage}`);
    expect(JSON.stringify(log.mock.calls)).not.toContain("ada@example.org");
    expect(server?.received).toEqual([]);
  });

  it("is refused with a wrong password", async () => {
    await expect(send({ mode: "starttls" }, { password: "wrong" })).resolves.toEqual({ status: "refused" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("wrong");
  });

  it("is unavailable when the server never answers, after the connection timeout", async () => {
    const started = Date.now();
    await expect(send({ mode: "starttls", silent: true }, { connectionTimeoutMs: 200 })).resolves.toEqual({ status: "unavailable" });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(log).toHaveBeenCalledWith("mailing: smtp server did not answer in time at greeting");
  });

  it("is unavailable when nothing listens on the port", async () => {
    const provider = smtp({ host: "127.0.0.1", port: 1, ...CREDENTIALS });
    await expect(provider.send(MESSAGE, { signal: new AbortController().signal })).resolves.toEqual({ status: "unavailable" });
    expect(log).toHaveBeenCalledWith("mailing: smtp connection failed (ECONNREFUSED) at connect");
  });

  it("closes the connection when the signal aborts", async () => {
    server = await startSmtpServer({ mode: "starttls", silent: true });
    const controller = new AbortController();
    const sending = smtp({ host: "localhost", port: server.port, preferIpv4: true, ...CREDENTIALS }).send(MESSAGE, { signal: controller.signal });
    setTimeout(() => controller.abort(), 50);
    await expect(sending).resolves.toEqual({ status: "unavailable" });
    expect(log).toHaveBeenCalledWith("mailing: smtp send aborted at greeting");
  });

  it("needs SMTPUTF8 for a non-ASCII address", async () => {
    const message = { ...MESSAGE, to: "zoë@example.org" };
    await expect(send({ mode: "starttls" }, {}, message)).resolves.toEqual({ status: "rejected" });
    await server?.close();
    await expect(send({ mode: "starttls", smtpUtf8: true }, {}, message)).resolves.toMatchObject({ status: "sent" });
    expect(server?.commands).toContain("MAIL FROM:<sender@example.com> SMTPUTF8");
  });
});

describe("SMTP helpers", () => {
  it("parses multi-line replies and enhanced codes", () => {
    expect(parseReply(["250-localhost", "250 AUTH PLAIN"])).toEqual({ code: 250, enhancedCode: null, lines: ["localhost", "AUTH PLAIN"] });
    expect(parseReply(["550 5.4.5 Daily limit"])).toMatchObject({ code: 550, enhancedCode: "5.4.5" });
    expect(parseReply(["garbage"])).toMatchObject({ code: 451, enhancedCode: null });
  });

  it("maps 4xx to unavailable whatever the stage, and authentication codes to refused", () => {
    expect(readSmtpOutcome({ code: 421, enhancedCode: null, lines: [] }, "auth")).toEqual({ status: "unavailable" });
    expect(readSmtpOutcome({ code: 452, enhancedCode: "4.5.3", lines: [] }, "rcpt")).toEqual({ status: "unavailable" });
    expect(readSmtpOutcome({ code: 534, enhancedCode: "5.7.9", lines: [] }, "auth")).toEqual({ status: "refused" });
  });

  it("doubles leading dots", () => {
    expect(dotStuff(".a\r\nb\r\n..c\r\n")).toBe("..a\r\nb\r\n...c\r\n");
  });
});
