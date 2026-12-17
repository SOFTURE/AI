// DNS blocklists: is a sending IP on a DNSBL, or a sending domain on an RHSBL? A list answers a query with an A record
// in 127.0.0.0/8 when the name is listed and NXDOMAIN when it is not. Lists also answer refusals in the same shape
// (Spamhaus `127.255.255.254` for a query through a public resolver, SURBL `127.0.0.1` for a blocked resolver), and
// some resolvers rewrite NXDOMAIN. So a list is asked for its own test entry first, through the same resolver: only
// when that answers "listed" are its other answers trusted; otherwise every target of that list is `unknown`, never
// `clean`.
import { resolve4 as resolve4Records } from "node:dns/promises";
import { isIPv4, isIPv6 } from "node:net";

export type BlocklistTargetKind = "ip" | "domain";

export interface Blocklist {
  /** A short name for reports, e.g. `spamhaus-zen`. */
  readonly name: string;
  /** The DNS zone queried, e.g. `zen.spamhaus.org`. */
  readonly zone: string;
  /** What the list holds: IPs (DNSBL) or domains (RHSBL). */
  readonly kind: BlocklistTargetKind;
  /** An entry the list always holds, asked first to prove the list answers this resolver (`127.0.0.2`, `dbltest.com`). */
  readonly testEntry: string;
  /** Answers that are refusals, not listings, besides `127.255.255.0/24`; e.g. SURBL's `127.0.0.1`. */
  readonly refusalAnswers?: readonly string[];
}

/**
 * Spamhaus ZEN (IPs), Spamhaus DBL and SURBL (domains). Spamhaus refuses queries through public resolvers (8.8.8.8,
 * 1.1.1.1), and both are free for low volumes only: a commercial sender uses its own mirror or a DQS zone, passed in
 * `blocklists`.
 */
export const DEFAULT_BLOCKLISTS: readonly Blocklist[] = [
  { name: "spamhaus-zen", zone: "zen.spamhaus.org", kind: "ip", testEntry: "127.0.0.2" },
  { name: "spamhaus-dbl", zone: "dbl.spamhaus.org", kind: "domain", testEntry: "dbltest.com" },
  { name: "surbl", zone: "multi.surbl.org", kind: "domain", testEntry: "test.surbl.org", refusalAnswers: ["127.0.0.1"] },
];

export type BlocklistStatus = "listed" | "clean" | "unknown";

/**
 * Why a target got its status: `listed` / `not-listed` from the list, or why it could not be read: the list refused
 * this resolver (`refused`), its test entry was not listed (`test-entry-missing`), the lookup failed
 * (`lookup-failed`), or the target does not fit the list (`unsupported-target`).
 */
export type BlocklistFinding = "listed" | "not-listed" | "refused" | "test-entry-missing" | "lookup-failed" | "unsupported-target";

export interface BlocklistResult {
  readonly list: string;
  readonly target: string;
  readonly kind: BlocklistTargetKind;
  readonly status: BlocklistStatus;
  readonly finding: BlocklistFinding;
  /** The list's answers for a listed target (the return codes say why), else `[]`. */
  readonly answers: readonly string[];
  /** True when the answer came from the cache. */
  readonly fromCache?: boolean;
}

export type ResolveA = (hostname: string) => Promise<string[]>;

/** Results kept between checks, keyed by list and target; `createBlocklistCache` gives one. */
export interface BlocklistCache {
  get(key: string): BlocklistResult | undefined;
  set(key: string, result: BlocklistResult): void;
}

export interface CheckBlocklistsOptions {
  /** The sending IPs (IPv4 or IPv6). */
  readonly ips?: readonly string[];
  /** The sending domains: `from`'s, the DKIM `d=` and the return path. */
  readonly domains?: readonly string[];
  /** Default `DEFAULT_BLOCKLISTS`. */
  readonly blocklists?: readonly Blocklist[];
  readonly resolve4?: ResolveA;
  readonly cache?: BlocklistCache;
}

const NO_RECORD_CODES = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);

type Answer = { readonly kind: "records"; readonly records: string[] } | { readonly kind: "none" } | { readonly kind: "error" };

/** Checks every target against every list of its kind. Never throws: a failed lookup is a finding. */
export async function checkBlocklists(options: CheckBlocklistsOptions): Promise<BlocklistResult[]> {
  const resolve4 = options.resolve4 ?? resolve4Records;
  const lists = options.blocklists ?? DEFAULT_BLOCKLISTS;
  const targets: Record<BlocklistTargetKind, string[]> = {
    ip: [...new Set((options.ips ?? []).map((ip) => ip.trim().toLowerCase()))],
    domain: [...new Set((options.domains ?? []).map((domain) => domain.trim().toLowerCase().replace(/\.$/, "")))],
  };
  const perList = await Promise.all(lists.map((list) => checkList(list, targets[list.kind], resolve4, options.cache)));
  return perList.flat();
}

async function checkList(list: Blocklist, targets: readonly string[], resolve4: ResolveA, cache: BlocklistCache | undefined): Promise<BlocklistResult[]> {
  if (targets.length === 0) return [];
  const pending = targets.filter((target) => cache?.get(getCacheKey(list, target)) === undefined);
  const fresh = new Map<string, BlocklistResult>();
  if (pending.length > 0) {
    const probe = await askList(list, list.testEntry, resolve4);
    const trusted = probe.status === "listed";
    const results = trusted
      ? await Promise.all(pending.map((target) => askList(list, target, resolve4)))
      : pending.map((target) => ({ ...unknown(list, target, probe.finding === "refused" ? "refused" : probe.finding === "lookup-failed" ? "lookup-failed" : "test-entry-missing") }));
    for (const result of results) {
      fresh.set(result.target, result);
      // Only a trusted answer is kept: an unknown one is asked again next time.
      if (result.status !== "unknown") cache?.set(getCacheKey(list, result.target), result);
    }
  }
  return targets.map((target) => {
    const cached = fresh.has(target) ? undefined : cache?.get(getCacheKey(list, target));
    return fresh.get(target) ?? (cached === undefined ? unknown(list, target, "lookup-failed") : { ...cached, fromCache: true });
  });
}

function getCacheKey(list: Blocklist, target: string): string {
  return `${list.name}|${list.zone}|${target}`;
}

function unknown(list: Blocklist, target: string, finding: BlocklistFinding): BlocklistResult {
  return { list: list.name, target, kind: list.kind, status: "unknown", finding, answers: [] };
}

async function askList(list: Blocklist, target: string, resolve4: ResolveA): Promise<BlocklistResult> {
  const name = getQueryName(list, target);
  if (name === null) return unknown(list, target, "unsupported-target");
  const answer = await lookup(resolve4, name);
  if (answer.kind === "error") return unknown(list, target, "lookup-failed");
  if (answer.kind === "none") return { list: list.name, target, kind: list.kind, status: "clean", finding: "not-listed", answers: [] };
  const refusals = new Set(list.refusalAnswers ?? []);
  const isRefusal = answer.records.some((record) => record.startsWith("127.255.255.") || refusals.has(record) || !record.startsWith("127."));
  if (isRefusal) return unknown(list, target, "refused");
  return { list: list.name, target, kind: list.kind, status: "listed", finding: "listed", answers: [...answer.records].sort() };
}

async function lookup(resolve4: ResolveA, name: string): Promise<Answer> {
  try {
    const records = await resolve4(name);
    return records.length === 0 ? { kind: "none" } : { kind: "records", records };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    return typeof code === "string" && NO_RECORD_CODES.has(code) ? { kind: "none" } : { kind: "error" };
  }
}

/** The name asked for `target` under the list's zone; null when the target does not fit the list. */
export function getQueryName(list: Pick<Blocklist, "zone" | "kind">, target: string): string | null {
  const zone = list.zone.toLowerCase().replace(/\.$/, "");
  if (list.kind === "domain") return isDomainName(target) ? `${target}.${zone}` : null;
  if (isIPv4(target)) return `${target.split(".").reverse().join(".")}.${zone}`;
  if (isIPv6(target) && !target.includes(".")) return `${expandIpv6(target).split("").reverse().join(".")}.${zone}`;
  return null;
}

function isDomainName(value: string): boolean {
  return value.length <= 253 && value.split(".").length >= 2 && value.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

/** The 32 hex nibbles of an IPv6 address, without colons. */
function expandIpv6(address: string): string {
  const [head = "", tail] = address.toLowerCase().split("::");
  const headGroups = head === "" ? [] : head.split(":");
  const tailGroups = tail === undefined || tail === "" ? [] : tail.split(":");
  const missing = 8 - headGroups.length - tailGroups.length;
  const groups = tail === undefined ? headGroups : [...headGroups, ...Array.from({ length: missing }, () => "0"), ...tailGroups];
  return groups.map((group) => group.padStart(4, "0")).join("");
}

/** An in-memory cache whose entries live `ttlMs` (default 6 hours) by `now()`. */
export function createBlocklistCache(options: { readonly ttlMs?: number; readonly now?: () => Date } = {}): BlocklistCache {
  const ttlMs = options.ttlMs ?? 6 * 60 * 60_000;
  const now = options.now ?? (() => new Date());
  const entries = new Map<string, { readonly result: BlocklistResult; readonly expiresAt: number }>();
  return {
    get(key) {
      const entry = entries.get(key);
      if (entry === undefined) return undefined;
      if (entry.expiresAt <= now().getTime()) {
        entries.delete(key);
        return undefined;
      }
      return entry.result;
    },
    set(key, result) {
      entries.set(key, { result, expiresAt: now().getTime() + ttlMs });
    },
  };
}
