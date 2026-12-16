// A local SMTP server for the smtp() tests: plain with STARTTLS, or TLS from the start, AUTH PLAIN and LOGIN, and a
// scripted reply per stage. The certificate is made by `openssl` once per run (Linux and macOS ship it), for
// `localhost` and 127.0.0.1, and handed to the client as its trusted authority.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSecureContext, TLSSocket } from "node:tls";

export interface TestCertificate {
  readonly key: string;
  readonly cert: string;
}

let certificate: TestCertificate | undefined;

/** A self-signed certificate for `localhost`, made once per test run. */
export function getTestCertificate(): TestCertificate {
  if (certificate !== undefined) return certificate;
  const dir = mkdtempSync(join(tmpdir(), "mailing-smtp-"));
  try {
    execFileSync(
      "openssl",
      ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem"), "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"],
      { stdio: "ignore" },
    );
    certificate = { key: readFileSync(join(dir, "key.pem"), "utf8"), cert: readFileSync(join(dir, "cert.pem"), "utf8") };
    return certificate;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The stages a test can script a reply for (the full reply line, e.g. `535 5.7.8 Bad credentials`). */
export type ScriptedStage = "greeting" | "ehlo" | "auth" | "mail" | "rcpt" | "data" | "message";

export interface SmtpServerOptions {
  /** `starttls`: plain, offers STARTTLS. `implicit`: TLS from the start. `plain-only`: never offers STARTTLS. */
  readonly mode: "starttls" | "implicit" | "plain-only";
  readonly user?: string;
  readonly password?: string;
  /** AUTH mechanisms to offer. Default `PLAIN LOGIN`. */
  readonly authMechanisms?: string;
  readonly replies?: Partial<Record<ScriptedStage, string>>;
  /** Accept connections and never answer. */
  readonly silent?: boolean;
  readonly smtpUtf8?: boolean;
}

export interface ReceivedMail {
  readonly mailFrom: string;
  readonly rcptTo: string;
  /** The DATA as received, dot-stuffing removed, lines ending in CRLF. */
  readonly data: string;
  readonly tls: boolean;
  readonly user: string | null;
}

export interface SmtpTestServer {
  readonly port: number;
  readonly ca: string;
  readonly received: ReceivedMail[];
  /** Every command line the server read, AUTH payloads included. */
  readonly commands: string[];
  close(): Promise<void>;
}

export async function startSmtpServer(options: SmtpServerOptions): Promise<SmtpTestServer> {
  const tlsCertificate = getTestCertificate();
  const context = createSecureContext({ key: tlsCertificate.key, cert: tlsCertificate.cert });
  const received: ReceivedMail[] = [];
  const commands: string[] = [];
  const sockets = new Set<Socket>();
  const server: Server = createServer((raw) => {
    sockets.add(raw);
    raw.on("close", () => sockets.delete(raw));
    if (options.silent === true) return;
    const socket = options.mode === "implicit" ? new TLSSocket(raw, { isServer: true, secureContext: context }) : raw;
    serve(socket, options.mode === "implicit");
  });

  function serve(socket: Socket, isTls: boolean, greets = true): void {
    let buffer = "";
    let inData = false;
    let dataLines: string[] = [];
    let mailFrom = "";
    let rcptTo = "";
    let user: string | null = null;
    let loginStep: "user" | "password" | null = null;
    let loginUser = "";
    const say = (line: string) => socket.write(`${line}\r\n`);
    const scripted = (stage: ScriptedStage, fallback: string) => options.replies?.[stage] ?? fallback;
    const checkLogin = (name: string, password: string) => {
      const isValid = name === (options.user ?? "sender@example.com") && password === (options.password ?? "app-password");
      if (isValid) user = name;
      say(isValid ? scripted("auth", "235 2.7.0 Accepted") : "535 5.7.8 Bad credentials");
    };

    socket.setEncoding("utf8");
    socket.on("error", () => undefined);
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      let end = buffer.indexOf("\r\n");
      while (end !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf("\r\n");
        if (inData) {
          if (line === ".") {
            inData = false;
            const reply = scripted("message", "250 2.0.0 OK queued");
            if (reply.startsWith("250")) received.push({ mailFrom, rcptTo, data: dataLines.map((text) => `${text}\r\n`).join(""), tls: isTls, user });
            say(reply);
          } else {
            dataLines.push(line.startsWith("..") ? line.slice(1) : line);
          }
          continue;
        }
        commands.push(line);
        if (loginStep === "user") {
          loginUser = Buffer.from(line, "base64").toString("utf8");
          loginStep = "password";
          say("334 UGFzc3dvcmQ6");
          continue;
        }
        if (loginStep === "password") {
          loginStep = null;
          checkLogin(loginUser, Buffer.from(line, "base64").toString("utf8"));
          continue;
        }
        const verb = line.split(" ")[0]?.toUpperCase() ?? "";
        if (verb === "EHLO") {
          const ehlo = options.replies?.ehlo;
          if (ehlo !== undefined) {
            say(ehlo);
            continue;
          }
          const extensions = [
            ...(options.mode === "starttls" && !isTls ? ["STARTTLS"] : []),
            `AUTH ${options.authMechanisms ?? "PLAIN LOGIN"}`,
            ...(options.smtpUtf8 === true ? ["SMTPUTF8"] : []),
          ];
          say("250-localhost greets you");
          extensions.forEach((extension, index) => say(`250${index === extensions.length - 1 ? " " : "-"}${extension}`));
        } else if (verb === "STARTTLS") {
          say("220 2.0.0 Ready to start TLS");
          socket.removeAllListeners("data");
          // RFC 3207: the session starts over under TLS, without a new greeting.
          serve(new TLSSocket(socket, { isServer: true, secureContext: context }), true, false);
          return;
        } else if (verb === "AUTH") {
          const [, mechanism = "", payload] = line.split(" ");
          if (mechanism.toUpperCase() === "PLAIN") {
            const [, name = "", password = ""] = Buffer.from(payload ?? "", "base64").toString("utf8").split("\u0000");
            checkLogin(name, password);
          } else {
            loginStep = "user";
            say("334 VXNlcm5hbWU6");
          }
        } else if (verb === "MAIL") {
          mailFrom = /<([^>]*)>/.exec(line)?.[1] ?? "";
          say(scripted("mail", "250 2.1.0 OK"));
        } else if (verb === "RCPT") {
          rcptTo = /<([^>]*)>/.exec(line)?.[1] ?? "";
          say(scripted("rcpt", "250 2.1.5 OK"));
        } else if (verb === "DATA") {
          const reply = scripted("data", "354 Go ahead");
          if (reply.startsWith("354")) {
            inData = true;
            dataLines = [];
          }
          say(reply);
        } else if (verb === "QUIT") {
          say("221 2.0.0 Bye");
          socket.end();
        } else {
          say("502 5.5.1 Unrecognized command");
        }
      }
    });
    if (greets) say(scripted("greeting", "220 localhost ESMTP test"));
  }

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    port,
    ca: tlsCertificate.cert,
    received,
    commands,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
