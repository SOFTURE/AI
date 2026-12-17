// One deliverability refresh, run by the jobs schedule (or by hand): the sender domains' DNS, the blocklists, the
// rates of the last days per provider group and the DMARC pass rate, each graded and stored as a check. A check that
// turns `bad` raises one alert through `onDeliverabilityAlert`, before anything is stored: a failing hook fails the
// refresh, and the next run alerts again instead of losing the alert.
import type { ModuleContext } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { deliverabilityChecks, type CheckStatus } from "../schema.js";
import { checkSenderDns, type CheckSenderDnsOptions, type DnsCheck } from "../server/dns.js";
import { getOwnDomains } from "../server/options.js";
import { checkBlocklists, type Blocklist, type BlocklistCache, type ResolveA } from "./blocklists.js";
import { listDeliverabilityChecks, pruneDeliverabilityChecks, readCheckId, type DeliverabilityCheck, type DeliverabilityCheckArea } from "./checks.js";
import { getDmarcSummary } from "./dmarc-store.js";
import { gradeCeiling, gradeFloor, resolveThresholds, type DeliverabilityThresholdsInput } from "./grading.js";
import { getDeliverabilityCounts, getRates, sumCounts } from "./metrics.js";

export type RefreshContext = ModuleContext<Queryable>;

/** A check that just turned `bad`. */
export interface DeliverabilityAlert {
  readonly checkId: string;
  readonly area: DeliverabilityCheckArea;
  readonly subject: string;
  readonly name: string;
  readonly finding: string;
  /** The status before, or null for a check seen for the first time. */
  readonly previousStatus: CheckStatus | null;
  readonly value: number | null;
  readonly sample: number | null;
}

/** Reacts to an alert, e.g. a message through `@softure-ai/alerts`. A throw fails the refresh; nothing is stored. */
export type OnDeliverabilityAlert = (alert: DeliverabilityAlert, ctx: RefreshContext) => Promise<void>;

export interface RefreshDeliverabilityOptions {
  /** The sending domains; default the domains of `from` and every named sender. */
  readonly domains?: readonly string[];
  /** The sending IPs checked against IP blocklists (with Google Workspace, Google's; usually left empty). */
  readonly ips?: readonly string[];
  /** The DNS check's options per domain, e.g. `GOOGLE_WORKSPACE_DNS`. */
  readonly dns?: Omit<CheckSenderDnsOptions, "replyTo" | "returnPath" | "inbound">;
  /** Default `DEFAULT_BLOCKLISTS`; `[]` skips the blocklists. */
  readonly blocklists?: readonly Blocklist[];
  /** How long a `listed` or `clean` blocklist answer is reused before the list is asked again. Default 6 hours. */
  readonly blocklistTtlMs?: number;
  /** The days the rates and the DMARC pass rate cover, counted back from now. Default 7. */
  readonly windowDays?: number;
  readonly thresholds?: DeliverabilityThresholdsInput;
  readonly onDeliverabilityAlert?: OnDeliverabilityAlert;
  readonly resolve4?: ResolveA;
}

export interface RefreshSummary {
  readonly checks: readonly DeliverabilityCheck[];
  readonly alerts: readonly DeliverabilityAlert[];
}

export const DEFAULT_BLOCKLIST_TTL_MS = 6 * 60 * 60_000;
export const DEFAULT_WINDOW_DAYS = 7;
const DAY_MS = 24 * 60 * 60_000;
/** Marks a blocklist answer reused from the stored check; the stored finding and time stay. */
const CACHED = "cached";

interface Measured {
  readonly checkId: string;
  readonly status: CheckStatus;
  readonly finding: string;
  readonly value: number | null;
  readonly sample: number | null;
}

/** Runs every check, alerts on new `bad` ones, stores the results and drops checks no longer run. */
export async function refreshDeliverability(ctx: RefreshContext, options: RefreshDeliverabilityOptions = {}): Promise<RefreshSummary> {
  const now = ctx.clock.now();
  const previous = new Map((await listDeliverabilityChecks(ctx)).map((check) => [check.checkId, check]));
  const domains = [...new Set((options.domains ?? getOwnDomains(ctx.config)).map((domain) => domain.trim().toLowerCase()))];
  const windowStart = new Date(now.getTime() - (options.windowDays ?? DEFAULT_WINDOW_DAYS) * DAY_MS);
  const [dns, blocklists, rates, dmarc] = await Promise.all([
    measureDns(domains, options),
    measureBlocklists(domains, options, previous, now),
    measureRates(ctx, { from: windowStart, to: now }, options),
    measureDmarc(ctx, domains, { from: windowStart, to: now }, options),
  ]);
  const measured = [...dns, ...blocklists, ...rates, ...dmarc];
  const alerts = measured
    .filter((check) => check.status === "bad" && previous.get(check.checkId)?.status !== "bad")
    .map(
      (check): DeliverabilityAlert => ({
        checkId: check.checkId,
        ...readCheckId(check.checkId),
        finding: check.finding,
        previousStatus: previous.get(check.checkId)?.status ?? null,
        value: check.value,
        sample: check.sample,
      }),
    );
  for (const alert of alerts) await options.onDeliverabilityAlert?.(alert, ctx);
  await ctx.db.transaction(async (tx) => {
    for (const check of measured) {
      const before = previous.get(check.checkId);
      // A blocklist answer reused from the cache keeps its own check time.
      const isCached = check.finding === CACHED;
      const checkedAt = isCached ? (before?.checkedAt ?? now) : now;
      const changedAt = before === undefined || before.status !== check.status ? now : before.changedAt;
      const row = { status: check.status, finding: isCached ? (before?.finding ?? check.finding) : check.finding, value: check.value, sample: check.sample, checkedAt, changedAt };
      await tx.insert(deliverabilityChecks).values({ checkId: check.checkId, ...row }).onConflictDoUpdate({ target: deliverabilityChecks.checkId, set: row });
    }
    await pruneDeliverabilityChecks({ db: tx }, measured.map((check) => check.checkId));
  });
  return { checks: await listDeliverabilityChecks(ctx), alerts };
}

function fromDns(checkId: string, check: DnsCheck): Measured {
  const status: CheckStatus = check.status === "pass" ? "ok" : check.status === "warn" ? "warn" : check.finding === "lookup-failed" ? "unknown" : "bad";
  return { checkId, status, finding: check.finding, value: null, sample: null };
}

async function measureDns(domains: readonly string[], options: RefreshDeliverabilityOptions): Promise<Measured[]> {
  const reports = await Promise.all(domains.map((domain) => checkSenderDns(domain, options.dns ?? {})));
  return reports.flatMap((report) => [
    fromDns(`dns:${report.domain}:spf`, report.spf),
    fromDns(`dns:${report.domain}:dkim`, report.dkim),
    fromDns(`dns:${report.domain}:dmarc`, report.dmarc),
  ]);
}

/** Blocklists, reusing a stored `listed` or `clean` answer younger than the TTL (marked `cached`). */
async function measureBlocklists(
  domains: readonly string[],
  options: RefreshDeliverabilityOptions,
  previous: ReadonlyMap<string, DeliverabilityCheck>,
  now: Date,
): Promise<Measured[]> {
  if (options.blocklists?.length === 0) return [];
  const ttlMs = options.blocklistTtlMs ?? DEFAULT_BLOCKLIST_TTL_MS;
  const cache: BlocklistCache = {
    get(key) {
      const [list = "", , target = ""] = key.split("|");
      const stored = previous.get(`blocklist:${list}:${target}`);
      if (stored === undefined || (stored.status !== "ok" && stored.status !== "bad") || now.getTime() - stored.checkedAt.getTime() >= ttlMs) return undefined;
      const listed = stored.status === "bad";
      return { list, target, kind: "domain", status: listed ? "listed" : "clean", finding: listed ? "listed" : "not-listed", answers: [] };
    },
    set() {
      // The refresh stores every answer itself.
    },
  };
  const results = await checkBlocklists({
    domains,
    ips: options.ips ?? [],
    ...(options.blocklists === undefined ? {} : { blocklists: options.blocklists }),
    ...(options.resolve4 === undefined ? {} : { resolve4: options.resolve4 }),
    cache,
  });
  return results.map((result) => ({
    checkId: `blocklist:${result.list}:${result.target}`,
    status: result.status === "listed" ? "bad" : result.status === "clean" ? "ok" : "unknown",
    finding: result.fromCache === true ? CACHED : result.finding,
    value: null,
    sample: null,
  }));
}

async function measureRates(ctx: RefreshContext, window: { readonly from: Date; readonly to: Date }, options: RefreshDeliverabilityOptions): Promise<Measured[]> {
  const thresholds = resolveThresholds(options.thresholds);
  const days = await getDeliverabilityCounts(ctx, window);
  const groups = new Map<string, typeof days>();
  for (const day of days) groups.set(day.group, [...(groups.get(day.group) ?? []), day]);
  const totals: [string, ReturnType<typeof sumCounts>][] = [["all", sumCounts(days)], ...[...groups.entries()].map(([group, rows]): [string, ReturnType<typeof sumCounts>] => [group, sumCounts(rows)])];
  return totals.flatMap(([group, counts]) => {
    const rates = getRates(counts);
    return [
      { checkId: `rate:${group}:bounce`, status: gradeCeiling(rates.bounceRate, counts.sent, thresholds.bounceRate, thresholds.minSample), finding: "rate", value: rates.bounceRate, sample: counts.sent },
      {
        checkId: `rate:${group}:complaint`,
        status: gradeCeiling(rates.complaintRate, counts.sent, thresholds.complaintRate, thresholds.minSample),
        finding: "rate",
        value: rates.complaintRate,
        sample: counts.sent,
      },
      { checkId: `rate:${group}:reply`, status: gradeFloor(rates.replyRate, counts.sent, thresholds.replyRate, thresholds.minSample), finding: "rate", value: rates.replyRate, sample: counts.sent },
    ];
  });
}

async function measureDmarc(
  ctx: RefreshContext,
  domains: readonly string[],
  window: { readonly from: Date; readonly to: Date },
  options: RefreshDeliverabilityOptions,
): Promise<Measured[]> {
  const thresholds = resolveThresholds(options.thresholds);
  return Promise.all(
    domains.map(async (domain) => {
      const days = await getDmarcSummary(ctx, { ...window, domain });
      const messages = days.reduce((total, day) => total + day.messages, 0);
      const passed = days.reduce((total, day) => total + day.passed, 0);
      const value = messages === 0 ? null : passed / messages;
      return { checkId: `dmarc:${domain}:pass-rate`, status: gradeFloor(value, messages, thresholds.dmarcPassRate, thresholds.minSample), finding: "rate", value, sample: messages };
    }),
  );
}
