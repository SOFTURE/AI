// Address verification: syntax, MX and the A fallback, null MX, disposable domains, resolver errors, and the SMTP
// probe against a local server (accepted, rejected, catch-all, greylisted, silent); role and placeholder addresses.
import { createServer, type Server, type Socket } from "node:net";
import {
  DEFAULT_PLACEHOLDER_DOMAINS,
  DEFAULT_PLACEHOLDER_LOCAL_PARTS,
  DEFAULT_ROLE_LOCAL_PARTS,
  isPlaceholderAddress,
  isRoleAddress,
  probeMailbox,
  verifyAddress,
  type AddressVerification,
  type VerifyAddressOptions,
} from "@softure-ai/mailing/deliverability";
import type { MxRecord } from "@softure-ai/mailing/server";
import { afterEach, describe, expect, it } from "vitest";
import { tableResolver } from "./deliverability-support.js";

const MX = { resolveMx: tableResolver({ "example.org": [{ exchange: "mx2.example.org", priority: 20 }, { exchange: "mx1.example.org", priority: 10 }] }) };
const PROBE = { clientName: "mail.example.com", mailFrom: "probe@mail.example.com", timeoutMs: 500 };

describe("verifyAddress without the probe", () => {
  it.each<[string, string, VerifyAddressOptions, AddressVerification]>([
    ["not an address", "ada.example.org", {}, { status: "undeliverable", finding: "syntax", mailServer: null }],
    ["a domain with MX, the best one asked", "ada@example.org", MX, { status: "deliverable", finding: "mail-server", mailServer: "mx1.example.org" }],
    [
      "a domain without MX but with an A record",
      "ada@example.net",
      { resolveMx: tableResolver<MxRecord>({}), resolve4: tableResolver({ "example.net": ["192.0.2.5"] }), resolve6: tableResolver<string>({}) },
      { status: "deliverable", finding: "mail-server", mailServer: "example.net" },
    ],
    [
      "a domain without MX, A or AAAA",
      "ada@gone.example",
      { resolveMx: tableResolver<MxRecord>({}), resolve4: tableResolver<string>({}), resolve6: tableResolver<string>({}) },
      { status: "undeliverable", finding: "no-mail-server", mailServer: null },
    ],
    ["a null MX", "ada@nomail.example", { resolveMx: tableResolver({ "nomail.example": [{ exchange: "", priority: 0 }] }) }, { status: "undeliverable", finding: "null-mx", mailServer: null }],
    ["a resolver error (never a hard fail)", "ada@example.org", { resolveMx: tableResolver({ "example.org": "ESERVFAIL" }) }, { status: "unknown", finding: "dns-error", mailServer: null }],
    [
      "an A lookup that fails after no MX",
      "ada@example.net",
      { resolveMx: tableResolver<MxRecord>({}), resolve4: tableResolver({ "example.net": "ETIMEOUT" }), resolve6: tableResolver<string>({}) },
      { status: "unknown", finding: "dns-error", mailServer: null },
    ],
    [
      "a disposable domain",
      "x@mailinator.com",
      { resolveMx: tableResolver({ "mailinator.com": [{ exchange: "mail.mailinator.com", priority: 1 }] }) },
      { status: "risky", finding: "disposable", mailServer: "mail.mailinator.com" },
    ],
    [
      "a domain on the app's own disposable list",
      "ada@example.org",
      { ...MX, disposableDomains: ["Example.org"] },
      { status: "risky", finding: "disposable", mailServer: "mx1.example.org" },
    ],
  ])("verifies %s", async (_case, address, options, expected) => {
    expect(await verifyAddress(address, options)).toEqual(expected);
  });
});

/** A resolver that fails the test when asked: the check must decide without DNS. */
function noLookup(): Promise<never> {
  throw new Error("verifyAddress asked DNS for an address it should have decided without a lookup");
}

const NO_DNS = { resolveMx: noLookup, resolve4: noLookup, resolve6: noLookup };
const NO_PROBE = { probe: noLookup };

describe("verifyAddress with role addresses", () => {
  it("lists the data-protection, technical and no-reply local parts by default", () => {
    expect(DEFAULT_ROLE_LOCAL_PARTS).toEqual([
      "abuse",
      "do-not-reply",
      "donotreply",
      "dpo",
      "gdpr",
      "hostmaster",
      "iod",
      "mailer-daemon",
      "no-reply",
      "no_reply",
      "noreply",
      "postmaster",
      "privacy",
      "rodo",
      "webmaster",
    ]);
  });

  it.each(DEFAULT_ROLE_LOCAL_PARTS.map((localPart) => [localPart]))("marks %s@ as a risky role address with its mail server", async (localPart) => {
    expect(await verifyAddress(`${localPart}@example.org`, MX)).toEqual({ status: "risky", finding: "role", mailServer: "mx1.example.org" });
  });

  it.each([["info"], ["contact"], ["office"], ["biuro"], ["ada.lovelace"]])("keeps %s@ deliverable", async (localPart) => {
    expect(await verifyAddress(`${localPart}@example.org`, MX)).toEqual({ status: "deliverable", finding: "mail-server", mailServer: "mx1.example.org" });
  });

  it("matches the local part in any case and without a +tag", async () => {
    expect(await verifyAddress("NoReply+invoice-42@Example.org", MX)).toEqual({ status: "risky", finding: "role", mailServer: "mx1.example.org" });
  });

  it("replaces the default list with roleLocalParts", async () => {
    const options = { ...MX, roleLocalParts: ["Sales"] };
    expect(await verifyAddress("sales@example.org", options)).toEqual({ status: "risky", finding: "role", mailServer: "mx1.example.org" });
    expect(await verifyAddress("iod@example.org", options)).toEqual({ status: "deliverable", finding: "mail-server", mailServer: "mx1.example.org" });
  });

  it("keeps a domain that takes no mail undeliverable", async () => {
    const nullMx = { resolveMx: tableResolver({ "nomail.example": [{ exchange: "", priority: 0 }] }) };
    expect(await verifyAddress("iod@nomail.example", nullMx)).toEqual({ status: "undeliverable", finding: "null-mx", mailServer: null });
    const none = { resolveMx: tableResolver<MxRecord>({}), resolve4: tableResolver<string>({}), resolve6: tableResolver<string>({}) };
    expect(await verifyAddress("iod@gone.example", none)).toEqual({ status: "undeliverable", finding: "no-mail-server", mailServer: null });
    expect(await verifyAddress("iod@example.org", { resolveMx: tableResolver({ "example.org": "ESERVFAIL" }) })).toEqual({ status: "unknown", finding: "dns-error", mailServer: null });
  });

  it("reports a disposable domain before the role", async () => {
    const options = { resolveMx: tableResolver({ "mailinator.com": [{ exchange: "mail.mailinator.com", priority: 1 }] }) };
    expect(await verifyAddress("noreply@mailinator.com", options)).toEqual({ status: "risky", finding: "disposable", mailServer: "mail.mailinator.com" });
  });

  it("does not probe a role mailbox", async () => {
    expect(await verifyAddress("abuse@example.org", { ...MX, ...NO_PROBE, smtpProbe: PROBE })).toEqual({ status: "risky", finding: "role", mailServer: "mx1.example.org" });
  });
});

describe("verifyAddress with placeholder addresses", () => {
  it("lists template local parts and domains by default", () => {
    expect(DEFAULT_PLACEHOLDER_LOCAL_PARTS).toEqual(["email", "example", "john.doe", "name", "test", "user", "your", "your.email", "your.name", "youremail", "yourname"]);
    expect(DEFAULT_PLACEHOLDER_DOMAINS).toEqual(["domain.com", "yourcompany.com", "yourdomain.com", "your-domain.com"]);
  });

  it.each(DEFAULT_PLACEHOLDER_LOCAL_PARTS.map((localPart) => [localPart]))("marks %s@ undeliverable without a lookup", async (localPart) => {
    expect(await verifyAddress(`${localPart}@example.org`, NO_DNS)).toEqual({ status: "undeliverable", finding: "placeholder", mailServer: null });
  });

  it.each(DEFAULT_PLACEHOLDER_DOMAINS.map((domain) => [domain]))("marks an address at %s undeliverable without a lookup", async (domain) => {
    expect(await verifyAddress(`ada@${domain.toUpperCase()}`, NO_DNS)).toEqual({ status: "undeliverable", finding: "placeholder", mailServer: null });
  });

  it("marks the template address name@domain.com", async () => {
    expect(await verifyAddress(" name@domain.com ", NO_DNS)).toEqual({ status: "undeliverable", finding: "placeholder", mailServer: null });
  });

  it("replaces the default lists with placeholderLocalParts and placeholderDomains", async () => {
    const options = { ...MX, placeholderLocalParts: ["Ada"], placeholderDomains: ["Example.org."] };
    expect(await verifyAddress("ada@example.net", { ...options, ...NO_DNS })).toEqual({ status: "undeliverable", finding: "placeholder", mailServer: null });
    expect(await verifyAddress("grace@example.org", { ...options, ...NO_DNS })).toEqual({ status: "undeliverable", finding: "placeholder", mailServer: null });
    expect(await verifyAddress("example@domain.com", { resolveMx: tableResolver({ "domain.com": [{ exchange: "mx.domain.com", priority: 1 }] }), placeholderLocalParts: [], placeholderDomains: [] })).toEqual({
      status: "deliverable",
      finding: "mail-server",
      mailServer: "mx.domain.com",
    });
  });

  it("reports a malformed address as syntax first", async () => {
    expect(await verifyAddress("example@", NO_DNS)).toEqual({ status: "undeliverable", finding: "syntax", mailServer: null });
  });
});

describe("isRoleAddress and isPlaceholderAddress", () => {
  it.each<[string, boolean]>([
    ["iod@example.org", true],
    ["RODO@example.org", true],
    ["no-reply+x@example.org", true],
    ["info@example.org", false],
    ["ada@example.org", false],
    ["iod", false],
    ["", false],
  ])("isRoleAddress(%j) is %s", (address, expected) => {
    expect(isRoleAddress(address)).toBe(expected);
  });

  it("takes roleLocalParts", () => {
    expect(isRoleAddress("sales@example.org", { roleLocalParts: ["sales"] })).toBe(true);
    expect(isRoleAddress("iod@example.org", { roleLocalParts: ["sales"] })).toBe(false);
  });

  it.each<[string, boolean]>([
    ["example@acme.test", true],
    ["Your.Name@acme.test", true],
    ["ada@yourdomain.com", true],
    ["ada@acme.test", false],
    ["iod@acme.test", false],
    ["example", false],
  ])("isPlaceholderAddress(%j) is %s", (address, expected) => {
    expect(isPlaceholderAddress(address)).toBe(expected);
  });

  it("takes placeholderLocalParts and placeholderDomains", () => {
    expect(isPlaceholderAddress("ada@acme.test", { placeholderDomains: ["acme.test"] })).toBe(true);
    expect(isPlaceholderAddress("example@acme.test", { placeholderLocalParts: [] })).toBe(false);
  });
});

type Rcpt = (address: string) => string;

/** A local SMTP server: greets, accepts EHLO and MAIL FROM, answers RCPT TO by `rcpt`, records the commands. */
async function startServer(rcpt: Rcpt, options: { readonly silent?: boolean; readonly greeting?: string } = {}): Promise<{ server: Server; port: number; commands: string[] }> {
  const commands: string[] = [];
  const server = createServer((socket: Socket) => {
    if (options.silent === true) return;
    socket.write(`${options.greeting ?? "220 mx.example.org ESMTP"}\r\n`);
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let end = buffer.indexOf("\r\n");
      while (end !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        commands.push(line.replace(/^RCPT TO:<[0-9a-f]{24}@/, "RCPT TO:<random@"));
        if (line.startsWith("EHLO")) socket.write("250-mx.example.org\r\n250 8BITMIME\r\n");
        else if (line.startsWith("MAIL FROM")) socket.write("250 2.1.0 OK\r\n");
        else if (line.startsWith("RCPT TO:<")) socket.write(`${rcpt(line.slice(9, -1))}\r\n`);
        else if (line === "QUIT") socket.end("221 2.0.0 Bye\r\n");
        else socket.write("500 5.5.1 Unknown\r\n");
        end = buffer.indexOf("\r\n");
      }
    });
    socket.on("error", () => undefined);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return { server, port: typeof address === "object" && address !== null ? address.port : 0, commands };
}

describe("the SMTP probe", () => {
  let server: Server | null = null;

  afterEach(async () => {
    const running = server;
    server = null;
    await new Promise<void>((resolve) => (running === null ? resolve() : running.close(() => resolve())));
  });

  async function verify(rcpt: Rcpt, serverOptions: { readonly silent?: boolean; readonly greeting?: string } = {}) {
    const started = await startServer(rcpt, serverOptions);
    server = started.server;
    const result = await verifyAddress("ada@example.org", { resolveMx: tableResolver({ "example.org": [{ exchange: "127.0.0.1", priority: 10 }] }), smtpProbe: { ...PROBE, port: started.port } });
    return { result, commands: started.commands };
  }

  it("accepts a mailbox the server takes and a random address it refuses, without sending DATA", async () => {
    const { result, commands } = await verify((address) => (address === "ada@example.org" ? "250 2.1.5 OK" : "550 5.1.1 No such user"));
    expect(result).toEqual({ status: "deliverable", finding: "mailbox-accepted", mailServer: "127.0.0.1" });
    await expect.poll(() => commands.at(-1)).toBe("QUIT");
    expect(commands).toEqual(["EHLO mail.example.com", "MAIL FROM:<probe@mail.example.com>", "RCPT TO:<ada@example.org>", "RCPT TO:<random@example.org>", "QUIT"]);
  });

  it("reads a 550 for the mailbox as undeliverable", async () => {
    const { result } = await verify(() => "550 5.1.1 No such user");
    expect(result).toEqual({ status: "undeliverable", finding: "mailbox-rejected", mailServer: "127.0.0.1" });
  });

  it("reads a server that accepts a random address as a catch-all: risky", async () => {
    const { result } = await verify(() => "250 2.1.5 OK");
    expect(result).toEqual({ status: "risky", finding: "catch-all", mailServer: "127.0.0.1" });
  });

  it("reads greylisting (450) as unknown", async () => {
    const { result } = await verify(() => "450 4.2.0 Greylisted, try again later");
    expect(result).toEqual({ status: "unknown", finding: "temporary", mailServer: "127.0.0.1" });
  });

  it("reads a server that never greets as unknown after the timeout", async () => {
    const started = Date.now();
    const { result } = await verify(() => "250 OK", { silent: true });
    expect(result).toEqual({ status: "unknown", finding: "probe-failed", mailServer: "127.0.0.1" });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("reads a server that refuses the client at the greeting as unknown", async () => {
    const { result } = await verify(() => "250 OK", { greeting: "554 5.7.1 Client host blocked" });
    expect(result).toEqual({ status: "unknown", finding: "probe-failed", mailServer: "127.0.0.1" });
  });

  it("reads a closed port as a failed connection", async () => {
    const closed = await startServer(() => "250 OK");
    const port = closed.port;
    await new Promise<void>((resolve) => closed.server.close(() => resolve()));
    expect(await probeMailbox("127.0.0.1", "ada@example.org", { ...PROBE, port })).toEqual({ status: "failed", stage: "connect", reason: "connection" });
  });

  it("skips the catch-all question when asked to", async () => {
    const started = await startServer(() => "250 OK");
    server = started.server;
    expect(await probeMailbox("127.0.0.1", "ada@example.org", { ...PROBE, port: started.port, detectCatchAll: false })).toEqual({ status: "accepted", catchAll: null });
    expect(started.commands.filter((command) => command.startsWith("RCPT"))).toEqual(["RCPT TO:<ada@example.org>"]);
  });
});
