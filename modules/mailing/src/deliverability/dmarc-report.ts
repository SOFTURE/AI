// DMARC aggregate reports (RFC 7489 appendix C): what receivers (Google, Microsoft, Yahoo, ...) saw of mail that
// claimed the domain, one row per sending source. The app feeds the attachment's bytes from wherever it gets them (a
// mailbox sync, an inbound webhook, a file); this module unpacks, parses and validates them.
import { err, ok, type Result } from "@softure-ai/core";
import { DEFAULT_MAX_REPORT_BYTES, unpackReport } from "./unpack.js";
import { getChild, getChildren, getText, parseXml, type XmlElement } from "./xml.js";

export type DmarcDisposition = "none" | "quarantine" | "reject";
export type DmarcResult = "pass" | "fail";

export interface DmarcAuthResult {
  readonly domain: string;
  /** The raw result (`pass`, `fail`, `neutral`, `temperror`, ...), lower-cased. */
  readonly result: string;
}

export interface DmarcRecord {
  readonly sourceIp: string;
  readonly count: number;
  readonly disposition: DmarcDisposition;
  /** The DKIM result DMARC evaluated (aligned). */
  readonly dkim: DmarcResult;
  /** The SPF result DMARC evaluated (aligned). */
  readonly spf: DmarcResult;
  /** DMARC's verdict: aligned DKIM or SPF passed. */
  readonly passed: boolean;
  readonly headerFrom: string;
  readonly dkimResults: readonly DmarcAuthResult[];
  readonly spfResults: readonly DmarcAuthResult[];
}

export interface DmarcReport {
  /** The reporter (`google.com`, `Enterprise Outlook`, `Yahoo`). */
  readonly orgName: string;
  readonly reportId: string;
  /** The domain of the published policy. */
  readonly domain: string;
  readonly begin: Date;
  readonly end: Date;
  /** The published `p=`, when the report carries it. */
  readonly policy: DmarcDisposition | null;
  readonly records: readonly DmarcRecord[];
}

/**
 * Why bytes are not a report: bigger than the cap unpacked (`report_too_large`), not readable as XML or as an archive
 * (`report_unreadable`, a DOCTYPE included), or XML that is no aggregate report or lacks a required field
 * (`report_invalid`).
 */
export type DmarcReportErrorCode = "mailing.report_too_large" | "mailing.report_unreadable" | "mailing.report_invalid";

export interface ParseDmarcReportOptions {
  /** The largest unpacked report read; default 10 MB. */
  readonly maxBytes?: number;
}

const MAX_TEXT_LENGTH = 255;
const MAX_DOMAIN_LENGTH = 253;

/** Parses an aggregate report from XML, `.gz` or `.zip` bytes. Never throws. */
export function parseDmarcReport(input: Uint8Array, options: ParseDmarcReportOptions = {}): Result<DmarcReport, DmarcReportErrorCode> {
  const unpacked = unpackReport(input, options.maxBytes ?? DEFAULT_MAX_REPORT_BYTES);
  if (!unpacked.ok) return err(unpacked.error === "too-large" ? "mailing.report_too_large" : "mailing.report_unreadable");
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(unpacked.bytes);
  } catch {
    return err("mailing.report_unreadable");
  }
  const parsed = parseXml(source);
  if (!parsed.ok) return err("mailing.report_unreadable");
  const report = readReport(parsed.root);
  return report === null ? err("mailing.report_invalid") : ok(report);
}

function readReport(root: XmlElement): DmarcReport | null {
  if (root.name !== "feedback") return null;
  const metadata = getChild(root, "report_metadata");
  const published = getChild(root, "policy_published");
  const orgName = readBounded(getText(metadata, "org_name"), MAX_TEXT_LENGTH);
  const reportId = readBounded(getText(metadata, "report_id"), MAX_TEXT_LENGTH);
  const domain = readBounded(getText(published, "domain")?.toLowerCase(), MAX_DOMAIN_LENGTH);
  const begin = readUnixSeconds(getText(metadata, "date_range", "begin"));
  const end = readUnixSeconds(getText(metadata, "date_range", "end"));
  if (orgName === null || reportId === null || domain === null || begin === null || end === null || end < begin) return null;
  const records: DmarcRecord[] = [];
  for (const element of getChildren(root, "record")) {
    const record = readRecord(element);
    if (record === null) return null;
    records.push(record);
  }
  return { orgName, reportId, domain, begin, end, policy: readDisposition(getText(published, "p")), records };
}

function readRecord(element: XmlElement): DmarcRecord | null {
  const row = getChild(element, "row");
  const evaluated = getChild(row, "policy_evaluated");
  const sourceIp = readIp(getText(row, "source_ip"));
  const count = readCount(getText(row, "count"));
  const disposition = readDisposition(getText(evaluated, "disposition"));
  const dkim = readResult(getText(evaluated, "dkim"));
  const spf = readResult(getText(evaluated, "spf"));
  const headerFrom = readBounded(getText(element, "identifiers", "header_from")?.toLowerCase(), MAX_DOMAIN_LENGTH) ?? "";
  if (sourceIp === null || count === null || disposition === null || dkim === null || spf === null) return null;
  const auth = getChild(element, "auth_results");
  return {
    sourceIp,
    count,
    disposition,
    dkim,
    spf,
    passed: dkim === "pass" || spf === "pass",
    headerFrom,
    dkimResults: readAuthResults(auth, "dkim"),
    spfResults: readAuthResults(auth, "spf"),
  };
}

function readAuthResults(auth: XmlElement | undefined, name: "dkim" | "spf"): DmarcAuthResult[] {
  return getChildren(auth, name).map((result) => ({ domain: (getText(result, "domain") ?? "").toLowerCase(), result: (getText(result, "result") ?? "").toLowerCase() }));
}

function readBounded(value: string | undefined, max: number): string | null {
  return value === undefined || value === "" || value.length > max ? null : value;
}

function readUnixSeconds(value: string | undefined): Date | null {
  if (value === undefined || !/^\d{1,12}$/.test(value)) return null;
  return new Date(Number(value) * 1000);
}

function readCount(value: string | undefined): number | null {
  if (value === undefined || !/^\d{1,9}$/.test(value)) return null;
  return Number(value);
}

function readDisposition(value: string | undefined): DmarcDisposition | null {
  const lower = value?.toLowerCase();
  return lower === "none" || lower === "quarantine" || lower === "reject" ? lower : null;
}

/** `pass` or `fail`; reporters also write `softfail`, `neutral` or an error, all of which DMARC counts as not passing. */
function readResult(value: string | undefined): DmarcResult | null {
  if (value === undefined || value === "") return null;
  return value.toLowerCase() === "pass" ? "pass" : "fail";
}

/** An IPv4 or IPv6 address, as text (no zone index). */
function readIp(value: string | undefined): string | null {
  if (value === undefined) return null;
  const ip = value.trim().toLowerCase();
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)) return ip.split(".").every((part) => Number(part) <= 255) ? ip : null;
  return ip.length >= 2 && ip.length <= 45 && /^[0-9a-f:.]+$/.test(ip) && ip.includes(":") ? ip : null;
}
