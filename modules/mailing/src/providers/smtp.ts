// The SMTP adapter (RFC 5321) for sending from an app's own mailbox, e.g. a Google Workspace account. One connection
// per mail: TLS from the start (port 465) or STARTTLS (587, RFC 3207) before anything else, then AUTH (RFC 4954),
// MAIL FROM, RCPT TO and DATA. A server that does not offer STARTTLS never gets the password. Replies are read by code
// (and enhanced status code, RFC 3463) only: their text can echo the address, so it is never logged or returned.
// Node only: `node:tls` is not available on Workers, so this file is reachable only from `@softure-ai/mailing/smtp`.
import { connect as connectTcp, type Socket } from "node:net";
import { connect as connectTls, rootCertificates, type TLSSocket } from "node:tls";
import type { MailProvider, ProviderMessage, ProviderOutcome } from "../contract.js";
import { buildMimeMessage } from "../mime.js";

export const SMTP_USER_ENV = "SMTP_USER";
export const SMTP_PASSWORD_ENV = "SMTP_PASSWORD";
export const DEFAULT_SMTP_TIMEOUT_MS = 10_000;

/** `implicit`: TLS from the first byte (port 465). `starttls`: plain, then STARTTLS before AUTH (port 587). */
export type SmtpTlsMode = "implicit" | "starttls";

export interface SmtpOptions {
  /** The server, e.g. `smtp.gmail.com`. */
  readonly host: string;
  /** Default: 465 for `implicit`, 587 for `starttls`. */
  readonly port?: number;
  /** Default `starttls`. */
  readonly tls?: SmtpTlsMode;
  /** Default: `process.env.SMTP_USER`, read on every send. */
  readonly user?: string;
  /** Default: `process.env.SMTP_PASSWORD`, read on every send (for Gmail an app password). */
  readonly password?: string;
  /** How long connecting, and then each reply, may take before the send is `unavailable`. Default 10 000. */
  readonly connectionTimeoutMs?: number;
  /** Connect over IPv4 only, for hosts whose IPv6 route is broken or blocked. Default false. */
  readonly preferIpv4?: boolean;
  /** Extra certificate authorities to trust in PEM (a private CA, or a test server's certificate). */
  readonly ca?: string | readonly string[];
  /** The name the client gives in EHLO. Default `localhost`, as many clients do; servers do not trust it. */
  readonly clientName?: string;
}

/** Where in the exchange a reply or a failure came. */
export type SmtpStage = "connect" | "greeting" | "ehlo" | "starttls" | "auth" | "mail" | "rcpt" | "data" | "message";

/** An SMTP reply: its code, the enhanced status code when the server sent one, and its lines (never logged). */
export interface SmtpReply {
  readonly code: number;
  readonly enhancedCode: string | null;
  readonly lines: readonly string[];
}

/** Sends through an SMTP server with the account's own credentials. */
export function smtp(options: SmtpOptions): MailProvider {
  return {
    name: "smtp",
    supportsAttachments: true,
    send: async (message, { signal }) => {
      const user = (options.user ?? process.env[SMTP_USER_ENV] ?? "").trim();
      const password = options.password ?? process.env[SMTP_PASSWORD_ENV] ?? "";
      if (user === "" || password === "") {
        // A deployment without credentials cannot send anything until they are set; never a caller error.
        const missing = user === "" ? SMTP_USER_ENV : SMTP_PASSWORD_ENV;
        console.error(`mailing: smtp has no credentials; set ${missing} or pass smtp({ user, password })`);
        return { status: "unavailable" };
      }
      return sendOverSmtp(options, { user, password }, message, signal);
    },
  };
}

/**
 * The outcome of a reply the exchange did not expect. Authentication codes refuse the account; Gmail's daily limit
 * (5.4.5) is a spent quota; 4xx is transient. A 5xx before the recipient (greeting, EHLO, STARTTLS, AUTH, MAIL FROM)
 * is about the sender or the connection, so every mail would fail the same way: refused. From RCPT on it is this mail.
 */
export function readSmtpOutcome(reply: SmtpReply, stage: SmtpStage): ProviderOutcome {
  if (reply.enhancedCode === "5.4.5") return { status: "quota_exceeded" };
  if (reply.code === 530 || reply.code === 534 || reply.code === 535 || reply.code === 538) return { status: "refused" };
  if (reply.code >= 400 && reply.code < 500) return { status: "unavailable" };
  const isAboutSender = stage !== "rcpt" && stage !== "data" && stage !== "message";
  return { status: reply.code >= 500 && isAboutSender ? "refused" : reply.code >= 500 ? "rejected" : "unavailable" };
}

interface Credentials {
  readonly user: string;
  readonly password: string;
}

/** Thrown inside the exchange and turned into an outcome at its end. */
class SmtpFailure extends Error {
  constructor(
    readonly stage: SmtpStage,
    readonly outcome: ProviderOutcome,
    readonly detail: string,
  ) {
    super(`smtp ${detail} at ${stage}`);
  }
}

async function sendOverSmtp(options: SmtpOptions, credentials: Credentials, message: ProviderMessage, signal: AbortSignal): Promise<ProviderOutcome> {
  const mime = buildMimeMessage(message);
  const tlsMode = options.tls ?? "starttls";
  const session = new SmtpSession({
    host: options.host,
    port: options.port ?? (tlsMode === "implicit" ? 465 : 587),
    tls: tlsMode,
    timeoutMs: options.connectionTimeoutMs ?? DEFAULT_SMTP_TIMEOUT_MS,
    family: options.preferIpv4 === true ? 4 : undefined,
    ca: options.ca === undefined ? undefined : typeof options.ca === "string" ? [options.ca] : [...options.ca],
    signal,
  });
  try {
    await session.open();
    await session.expect("greeting", null, [220]);
    let extensions = await session.hello(options.clientName ?? "localhost");
    if (tlsMode === "starttls") {
      if (!extensions.has("STARTTLS")) throw new SmtpFailure("starttls", { status: "unavailable" }, "server offers no STARTTLS");
      await session.expect("starttls", "STARTTLS", [220]);
      await session.upgrade();
      extensions = await session.hello(options.clientName ?? "localhost");
    }
    await session.authenticate(extensions, credentials);
    // eslint-disable-next-line no-control-regex -- a non-ASCII address needs SMTPUTF8 (RFC 6531).
    const needsUtf8 = /[^\x00-\x7f]/.test(mime.envelopeFrom + message.to);
    if (needsUtf8 && !extensions.has("SMTPUTF8")) throw new SmtpFailure("mail", { status: "rejected" }, "server offers no SMTPUTF8 for a non-ASCII address");
    await session.expect("mail", `MAIL FROM:<${mime.envelopeFrom}>${needsUtf8 ? " SMTPUTF8" : ""}`, [250]);
    await session.expect("rcpt", `RCPT TO:<${message.to}>`, [250, 251]);
    await session.expect("data", "DATA", [354]);
    await session.expect("message", `${dotStuff(mime.raw)}.`, [250]);
    session.quit();
    return { status: "sent", id: mime.messageId };
  } catch (error) {
    session.close();
    if (error instanceof SmtpFailure) {
      console.error(`mailing: smtp ${error.detail} at ${error.stage}`);
      return error.outcome;
    }
    throw error;
  }
}

/** Doubles a leading dot on every line (RFC 5321 §4.5.2), so no line of the message ends the DATA early. */
export function dotStuff(raw: string): string {
  return raw.replace(/^\./gm, "..");
}

interface SessionOptions {
  readonly host: string;
  readonly port: number;
  readonly tls: SmtpTlsMode;
  readonly timeoutMs: number;
  readonly family: 4 | undefined;
  readonly ca: string[] | undefined;
  readonly signal: AbortSignal;
}

/** One SMTP connection: a reply reader over the current socket (plain, then TLS after STARTTLS). */
class SmtpSession {
  private socket: Socket | TLSSocket | null = null;
  private buffer = "";
  private pending: string[] = [];
  private waiter: { resolve: (reply: SmtpReply) => void; reject: (error: Error) => void } | null = null;
  private failure: Error | null = null;
  private stage: SmtpStage = "connect";

  constructor(private readonly options: SessionOptions) {}

  async open(): Promise<void> {
    const { host, port, family, signal } = this.options;
    if (signal.aborted) throw new SmtpFailure("connect", { status: "unavailable" }, "send aborted");
    const socket = await this.connectWith((onReady) =>
      this.options.tls === "implicit"
        ? connectTls({ host, port, servername: host, ...(family === undefined ? {} : { family }), ...this.tlsTrust() }, onReady)
        : connectTcp({ host, port, ...(family === undefined ? {} : { family }) }, onReady),
    );
    this.attach(socket);
    signal.addEventListener("abort", () => this.fail(new SmtpFailure(this.stage, { status: "unavailable" }, "send aborted")), { once: true });
  }

  /** STARTTLS accepted: the same TCP connection, now under TLS; anything read before is discarded (RFC 3207 §4.2). */
  async upgrade(): Promise<void> {
    const plain = this.socket;
    if (plain === null) throw new SmtpFailure("starttls", { status: "unavailable" }, "connection closed");
    plain.removeAllListeners("data");
    plain.removeAllListeners("error");
    plain.removeAllListeners("close");
    plain.setTimeout(0);
    this.buffer = "";
    this.pending = [];
    this.stage = "starttls";
    const secure = await this.connectWith((onReady) => connectTls({ socket: plain, servername: this.options.host, ...this.tlsTrust() }, onReady));
    this.attach(secure);
  }

  /** EHLO, answering the extensions the server lists (upper-cased keywords, e.g. `STARTTLS`, `AUTH`). */
  async hello(clientName: string): Promise<Map<string, string>> {
    const reply = await this.expect("ehlo", `EHLO ${clientName}`, [250]);
    const extensions = new Map<string, string>();
    for (const line of reply.lines.slice(1)) {
      const [keyword = "", ...rest] = line.trim().split(/\s+/);
      extensions.set(keyword.toUpperCase(), rest.join(" ").toUpperCase());
    }
    return extensions;
  }

  /** AUTH PLAIN when offered, else AUTH LOGIN; a server that offers neither cannot be sent through. */
  async authenticate(extensions: ReadonlyMap<string, string>, { user, password }: Credentials): Promise<void> {
    const mechanisms = (extensions.get("AUTH") ?? "").split(" ");
    if (mechanisms.includes("PLAIN")) {
      await this.expect("auth", `AUTH PLAIN ${Buffer.from(`\u0000${user}\u0000${password}`).toString("base64")}`, [235]);
      return;
    }
    if (mechanisms.includes("LOGIN")) {
      await this.expect("auth", "AUTH LOGIN", [334]);
      await this.expect("auth", Buffer.from(user).toString("base64"), [334]);
      await this.expect("auth", Buffer.from(password).toString("base64"), [235]);
      return;
    }
    throw new SmtpFailure("auth", { status: "unavailable" }, "server offers no AUTH PLAIN or LOGIN");
  }

  /** Sends `command` (none for the greeting) and reads the reply; a code outside `accepted` ends the exchange. */
  async expect(stage: SmtpStage, command: string | null, accepted: readonly number[]): Promise<SmtpReply> {
    this.stage = stage;
    if (command !== null) this.write(`${command}\r\n`);
    const reply = await this.readReply();
    if (!accepted.includes(reply.code)) {
      const code = reply.enhancedCode === null ? String(reply.code) : `${String(reply.code)} ${reply.enhancedCode}`;
      throw new SmtpFailure(stage, readSmtpOutcome(reply, stage), `answered ${code}`);
    }
    return reply;
  }

  /** QUIT without waiting for the answer: the mail is accepted, and a slow goodbye must not hold the caller. */
  quit(): void {
    try {
      this.socket?.end("QUIT\r\n");
    } catch {
      // The mail was accepted; a connection that broke on the goodbye changes nothing.
    }
    this.socket?.setTimeout(0);
    this.socket?.unref();
  }

  close(): void {
    this.socket?.destroy();
  }

  private tlsTrust(): { ca?: string[] } {
    // Extra authorities are added to Node's own list, never replace it.
    return this.options.ca === undefined ? {} : { ca: [...this.options.ca, ...rootCertificates] };
  }

  /** Opens a socket and waits for it to be ready, within the timeout; a connection error is `unavailable`. */
  private connectWith<S extends Socket>(open: (onReady: () => void) => S): Promise<S> {
    const { signal } = this.options;
    return new Promise<S>((resolve, reject) => {
      const onAbort = () => {
        socket.destroy();
        reject(new SmtpFailure(this.stage, { status: "unavailable" }, "send aborted"));
      };
      const socket = open(() => {
        signal.removeEventListener("abort", onAbort);
        socket.removeAllListeners("error");
        socket.removeAllListeners("timeout");
        resolve(socket);
      });
      signal.addEventListener("abort", onAbort, { once: true });
      socket.setTimeout(this.options.timeoutMs);
      socket.once("timeout", () => {
        socket.destroy();
        reject(new SmtpFailure(this.stage, { status: "unavailable" }, "connection timed out"));
      });
      socket.once("error", (error: NodeJS.ErrnoException) => {
        reject(new SmtpFailure(this.stage, { status: "unavailable" }, `connection failed (${error.code ?? "error"})`));
      });
    });
  }

  private attach(socket: Socket | TLSSocket): void {
    this.socket = socket;
    socket.setEncoding("utf8");
    socket.setTimeout(this.options.timeoutMs);
    socket.on("data", (chunk: string) => {
      this.buffer += chunk;
      this.drainLines();
    });
    socket.on("timeout", () => this.fail(new SmtpFailure(this.stage, { status: "unavailable" }, "server did not answer in time")));
    socket.on("error", (error: NodeJS.ErrnoException) => this.fail(new SmtpFailure(this.stage, { status: "unavailable" }, `connection failed (${error.code ?? "error"})`)));
    socket.on("close", () => this.fail(new SmtpFailure(this.stage, { status: "unavailable" }, "connection closed")));
  }

  private write(text: string): void {
    if (this.failure !== null) throw this.failure;
    this.socket?.write(text);
  }

  private drainLines(): void {
    let end = this.buffer.indexOf("\n");
    while (end !== -1) {
      this.pending.push(this.buffer.slice(0, end).replace(/\r$/, ""));
      this.buffer = this.buffer.slice(end + 1);
      end = this.buffer.indexOf("\n");
    }
    this.deliverReply();
  }

  /** Hands a complete reply (lines `250-…` up to `250 …`) to the waiting reader. */
  private deliverReply(): void {
    if (this.waiter === null) return;
    const last = this.pending.findIndex((line) => !/^\d{3}-/.test(line));
    if (last === -1) return;
    const lines = this.pending.splice(0, last + 1);
    const waiter = this.waiter;
    this.waiter = null;
    waiter.resolve(parseReply(lines));
  }

  private readReply(): Promise<SmtpReply> {
    if (this.failure !== null) return Promise.reject(this.failure);
    return new Promise<SmtpReply>((resolve, reject) => {
      this.waiter = { resolve, reject };
      this.deliverReply();
    });
  }

  private fail(error: SmtpFailure): void {
    this.failure ??= error;
    this.socket?.destroy();
    const waiter = this.waiter;
    this.waiter = null;
    waiter?.reject(this.failure);
  }
}

const REPLY_LINE = /^(\d{3})[ -]?(.*)$/;
const ENHANCED_CODE = /^([245]\.\d{1,3}\.\d{1,3})(\s|$)/;

/** Code and enhanced code of a reply; a malformed reply reads as 451, a transient local error. */
export function parseReply(lines: readonly string[]): SmtpReply {
  const first = REPLY_LINE.exec(lines[0] ?? "");
  const code = first === null ? 451 : Number(first[1]);
  const enhancedCode = first === null ? null : (ENHANCED_CODE.exec(first[2] ?? "")?.[1] ?? null);
  return { code, enhancedCode, lines: lines.map((line) => REPLY_LINE.exec(line)?.[2] ?? line) };
}
