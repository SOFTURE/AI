// An SMTP mailbox probe: connect to the recipient's mail server, say EHLO and MAIL FROM, and ask RCPT TO for the
// address and for a random address on the same domain (an accepted random address means the server accepts every
// address: a catch-all, which tells nothing). It never sends DATA, so no mail is delivered. Many hosts block outgoing
// port 25 and many servers greylist or tarpit unknown clients: every such case reads as `unknown`, never as a verdict.
import { randomBytes } from "node:crypto";
import { connect, type Socket } from "node:net";
import { parseReply, type SmtpReply } from "../providers/smtp.js";

export const DEFAULT_PROBE_TIMEOUT_MS = 10_000;

export interface SmtpProbeOptions {
  /** The name given in EHLO; use the sending host's real name, or servers distrust the probe. */
  readonly clientName: string;
  /** The envelope sender of the probe, e.g. `probe@mail.example.com`; on a domain with SPF for this host. */
  readonly mailFrom: string;
  /** How long connecting, and then each reply, may take. Default 10 000. */
  readonly timeoutMs?: number;
  /** Default 25. */
  readonly port?: number;
  /** Ask a random address too, to detect a catch-all. Default true. */
  readonly detectCatchAll?: boolean;
}

/**
 * What the server said: the address `accepted` (and whether a random address was too), `rejected` (5xx), `temporary`
 * (4xx, greylisting), or `failed` before RCPT (no connection, a timeout, a refused sender).
 */
export type SmtpProbeResult =
  | { readonly status: "accepted"; readonly catchAll: boolean | null }
  | { readonly status: "rejected"; readonly code: number }
  | { readonly status: "temporary"; readonly code: number }
  | { readonly status: "failed"; readonly stage: "connect" | "greeting" | "ehlo" | "mail" | "rcpt"; readonly reason: "timeout" | "connection" | "refused" };

/** Probes `address` at `host`. Never throws. */
export async function probeMailbox(host: string, address: string, options: SmtpProbeOptions): Promise<SmtpProbeResult> {
  const session = new ProbeSession(options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS);
  try {
    const opened = await session.open(host, options.port ?? 25);
    if (opened !== null) return { status: "failed", stage: "connect", reason: opened };
    const steps: readonly [stage: "greeting" | "ehlo" | "mail", command: string | null][] = [
      ["greeting", null],
      ["ehlo", `EHLO ${options.clientName}`],
      ["mail", `MAIL FROM:<${options.mailFrom}>`],
    ];
    for (const [stage, command] of steps) {
      const reply = await session.ask(command);
      if (reply === null) return { status: "failed", stage, reason: session.failure ?? "connection" };
      if (reply.code >= 400) return { status: "failed", stage, reason: "refused" };
    }
    const target = await session.ask(`RCPT TO:<${address}>`);
    if (target === null) return { status: "failed", stage: "rcpt", reason: session.failure ?? "connection" };
    if (target.code >= 500) return { status: "rejected", code: target.code };
    if (target.code >= 400) return { status: "temporary", code: target.code };
    if (options.detectCatchAll === false) return { status: "accepted", catchAll: null };
    const domain = address.slice(address.lastIndexOf("@") + 1);
    const random = await session.ask(`RCPT TO:<${randomBytes(12).toString("hex")}@${domain}>`);
    return { status: "accepted", catchAll: readCatchAll(random) };
  } finally {
    session.quit();
  }
}

/** A random address accepted (2xx) means a catch-all, refused (5xx) means not; a 4xx or a lost connection tells nothing. */
function readCatchAll(reply: SmtpReply | null): boolean | null {
  if (reply === null || (reply.code >= 400 && reply.code < 500)) return null;
  return reply.code < 300;
}

/** One plain SMTP connection with a reply reader. */
class ProbeSession {
  private socket: Socket | null = null;
  private buffer = "";
  private lines: string[] = [];
  private waiter: ((reply: SmtpReply | null) => void) | null = null;
  failure: "timeout" | "connection" | null = null;

  constructor(private readonly timeoutMs: number) {}

  /** Connects; resolves null when connected, else why it failed. */
  open(host: string, port: number): Promise<"timeout" | "connection" | null> {
    return new Promise((resolve) => {
      const socket = connect({ host, port }, () => {
        socket.removeAllListeners("timeout");
        socket.removeAllListeners("error");
        this.attach(socket);
        resolve(null);
      });
      socket.setTimeout(this.timeoutMs);
      socket.once("timeout", () => {
        socket.destroy();
        resolve("timeout");
      });
      socket.once("error", () => resolve("connection"));
    });
  }

  /** Sends `command` (none for the greeting) and reads the reply; null when the connection failed or timed out. */
  ask(command: string | null): Promise<SmtpReply | null> {
    if (this.failure !== null || this.socket === null) return Promise.resolve(null);
    if (command !== null) this.socket.write(`${command}\r\n`);
    return new Promise((resolve) => {
      this.waiter = resolve;
      this.deliver();
    });
  }

  /** QUIT without waiting for the goodbye; the socket closes itself, or after one more timeout at the latest. */
  quit(): void {
    const socket = this.socket;
    if (socket === null) return;
    if (this.failure !== null) {
      socket.destroy();
      return;
    }
    this.failure = "connection";
    socket.removeAllListeners("timeout");
    socket.once("timeout", () => socket.destroy());
    socket.end("QUIT\r\n");
    socket.unref();
  }

  private attach(socket: Socket): void {
    this.socket = socket;
    socket.setEncoding("utf8");
    socket.setTimeout(this.timeoutMs);
    socket.on("data", (chunk: string) => {
      this.buffer += chunk;
      let end = this.buffer.indexOf("\n");
      while (end !== -1) {
        this.lines.push(this.buffer.slice(0, end).replace(/\r$/, ""));
        this.buffer = this.buffer.slice(end + 1);
        end = this.buffer.indexOf("\n");
      }
      this.deliver();
    });
    socket.on("timeout", () => this.fail("timeout"));
    socket.on("error", () => this.fail("connection"));
    socket.on("close", () => this.fail("connection"));
  }

  private deliver(): void {
    if (this.waiter === null) return;
    const last = this.lines.findIndex((line) => !/^\d{3}-/.test(line));
    if (last === -1) return;
    const waiter = this.waiter;
    this.waiter = null;
    waiter(parseReply(this.lines.splice(0, last + 1)));
  }

  private fail(reason: "timeout" | "connection"): void {
    this.failure ??= reason;
    this.socket?.destroy();
    const waiter = this.waiter;
    this.waiter = null;
    waiter?.(null);
  }
}
