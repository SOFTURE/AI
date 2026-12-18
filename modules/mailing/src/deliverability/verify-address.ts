// Address verification before a first mail: is the address well-formed, is it a placeholder from a page template,
// does its domain take mail (MX, or the A
// host when there is no MX; a null MX takes none), is it a throwaway domain, is it a role mailbox, and, when the app
// enables the SMTP probe, does the server accept the mailbox. A DNS or SMTP hiccup is `unknown`, never `undeliverable`: dropping a
// real lead on a timeout costs more than one bounce.
import { resolve4 as resolve4Records, resolve6 as resolve6Records, resolveMx as resolveMxRecords } from "node:dns/promises";
import { isSingleAddress } from "../address.js";
import { getAddressDomain } from "../recipient-groups.js";
import type { MxRecord } from "../server/dns.js";
import { isPlaceholderAddress, isRoleAddress, type PlaceholderAddressOptions, type RoleAddressOptions } from "./address-kind.js";
import { probeMailbox, type SmtpProbeOptions, type SmtpProbeResult } from "./smtp-probe.js";

export type AddressVerdict = "deliverable" | "undeliverable" | "risky" | "unknown";

/**
 * Why: `syntax` (not one address), `placeholder` (a sample address from a page template), `null-mx` (the domain takes no mail), `no-mail-server` (no MX and no A or AAAA),
 * `disposable` (a throwaway domain), `role` (a data-protection, technical or no-reply mailbox), `dns-error`, `mail-server` (MX found, the mailbox not probed),
 * `mailbox-accepted`, `mailbox-rejected`, `catch-all` (the server accepts any address), `temporary` (4xx,
 * greylisting), `probe-failed` (no connection or a timeout).
 */
export type AddressFinding =
  | "syntax"
  | "placeholder"
  | "null-mx"
  | "no-mail-server"
  | "disposable"
  | "role"
  | "dns-error"
  | "mail-server"
  | "mailbox-accepted"
  | "mailbox-rejected"
  | "catch-all"
  | "temporary"
  | "probe-failed";

export interface AddressVerification {
  readonly status: AddressVerdict;
  readonly finding: AddressFinding;
  /** The mail server asked (the best MX, or the domain itself without MX); null when none was found. */
  readonly mailServer: string | null;
}

/** A short list of throwaway-address domains; pass `disposableDomains` for a maintained one. */
export const DEFAULT_DISPOSABLE_DOMAINS: readonly string[] = [
  "10minutemail.com",
  "33mail.com",
  "dispostable.com",
  "getnada.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "maildrop.cc",
  "mailinator.com",
  "mailnesia.com",
  "mintemail.com",
  "mohmal.com",
  "sharklasers.com",
  "spamgourmet.com",
  "temp-mail.org",
  "tempmail.com",
  "tempmailo.com",
  "throwawaymail.com",
  "trashmail.com",
  "yopmail.com",
];

export interface VerifyAddressOptions extends RoleAddressOptions, PlaceholderAddressOptions {
  /** Replaces `DEFAULT_DISPOSABLE_DOMAINS`. */
  readonly disposableDomains?: readonly string[];
  /** Probes the mailbox over SMTP (port 25) when set; off by default. */
  readonly smtpProbe?: SmtpProbeOptions;
  readonly resolveMx?: (hostname: string) => Promise<MxRecord[]>;
  readonly resolve4?: (hostname: string) => Promise<string[]>;
  readonly resolve6?: (hostname: string) => Promise<string[]>;
  /** Replaces the probe, for tests. */
  readonly probe?: (host: string, address: string, options: SmtpProbeOptions) => Promise<SmtpProbeResult>;
}

const NO_RECORD_CODES = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);

type Answer<T> = { readonly kind: "records"; readonly records: T[] } | { readonly kind: "none" } | { readonly kind: "error" };

/** Verifies one address. Never throws. */
export async function verifyAddress(address: string, options: VerifyAddressOptions = {}): Promise<AddressVerification> {
  const trimmed = address.trim();
  if (!isSingleAddress(trimmed)) return { status: "undeliverable", finding: "syntax", mailServer: null };
  if (isPlaceholderAddress(trimmed, options)) return { status: "undeliverable", finding: "placeholder", mailServer: null };
  const domain = getAddressDomain(trimmed);
  const disposable = (options.disposableDomains ?? DEFAULT_DISPOSABLE_DOMAINS).some((listed) => listed.toLowerCase() === domain);
  const server = await findMailServer(domain, options);
  if (server.kind === "error") return { status: "unknown", finding: "dns-error", mailServer: null };
  if (server.kind === "null-mx") return { status: "undeliverable", finding: "null-mx", mailServer: null };
  if (server.kind === "none") return { status: "undeliverable", finding: "no-mail-server", mailServer: null };
  if (disposable) return { status: "risky", finding: "disposable", mailServer: server.host };
  if (isRoleAddress(trimmed, options)) return { status: "risky", finding: "role", mailServer: server.host };
  if (options.smtpProbe === undefined) return { status: "deliverable", finding: "mail-server", mailServer: server.host };
  const probe = await (options.probe ?? probeMailbox)(server.host, trimmed, options.smtpProbe);
  return { ...readProbe(probe), mailServer: server.host };
}

function readProbe(probe: SmtpProbeResult): Omit<AddressVerification, "mailServer"> {
  switch (probe.status) {
    case "accepted":
      return probe.catchAll === true ? { status: "risky", finding: "catch-all" } : { status: "deliverable", finding: "mailbox-accepted" };
    case "rejected":
      return { status: "undeliverable", finding: "mailbox-rejected" };
    case "temporary":
      return { status: "unknown", finding: "temporary" };
    case "failed":
      return { status: "unknown", finding: "probe-failed" };
  }
}

type MailServer = { readonly kind: "host"; readonly host: string } | { readonly kind: "null-mx" } | { readonly kind: "none" } | { readonly kind: "error" };

/** The best MX host; without MX, the domain itself when it has an A or AAAA record (RFC 5321 §5.1). */
async function findMailServer(domain: string, options: VerifyAddressOptions): Promise<MailServer> {
  const mx = await lookup(options.resolveMx ?? resolveMxRecords, domain);
  if (mx.kind === "error") return { kind: "error" };
  if (mx.kind === "records") {
    const sorted = [...mx.records].sort((left, right) => left.priority - right.priority);
    const best = sorted[0]?.exchange.trim().toLowerCase().replace(/\.$/, "") ?? "";
    // A null MX (RFC 7505): one record, exchange `.` (Node reports `""`).
    if (sorted.length === 1 && best === "") return { kind: "null-mx" };
    const host = sorted.map((record) => record.exchange.trim().toLowerCase().replace(/\.$/, "")).find((exchange) => exchange !== "");
    return host === undefined ? { kind: "null-mx" } : { kind: "host", host };
  }
  const [a, aaaa] = await Promise.all([lookup(options.resolve4 ?? resolve4Records, domain), lookup(options.resolve6 ?? resolve6Records, domain)]);
  if (a.kind === "records" || aaaa.kind === "records") return { kind: "host", host: domain };
  return a.kind === "error" || aaaa.kind === "error" ? { kind: "error" } : { kind: "none" };
}

async function lookup<T>(resolve: (host: string) => Promise<T[]>, host: string): Promise<Answer<T>> {
  try {
    const records = await resolve(host);
    return records.length === 0 ? { kind: "none" } : { kind: "records", records };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    return typeof code === "string" && NO_RECORD_CODES.has(code) ? { kind: "none" } : { kind: "error" };
  }
}
