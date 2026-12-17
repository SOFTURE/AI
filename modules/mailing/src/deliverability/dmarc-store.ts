// Stores DMARC aggregate reports once (per reporter and report id, rows per report and row index) and reads them back
// as a daily pass rate with the sources that failed. A report delivered twice (a mailbox re-synced, a webhook retried)
// changes nothing.
import { err, ok, type ModuleContext, type Result } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { and, gte, lt, sql } from "drizzle-orm";
import { dmarcRecords, dmarcReports } from "../schema.js";
import { parseDmarcReport, type DmarcReport, type DmarcReportErrorCode, type ParseDmarcReportOptions } from "./dmarc-report.js";

export type DeliverabilityContext = ModuleContext<Queryable>;

export interface StoredDmarcReport {
  /** `stored` for a new report, `duplicate` when it was stored before (nothing written). */
  readonly status: "stored" | "duplicate";
  readonly orgName: string;
  readonly reportId: string;
  readonly records: number;
}

/** Stores a parsed report and its rows in one transaction, once. Throws on a database failure. */
export async function storeDmarcReport(ctx: DeliverabilityContext, report: DmarcReport): Promise<StoredDmarcReport> {
  return ctx.db.transaction(async (tx) => {
    const inserted = await tx
      .insert(dmarcReports)
      .values({
        orgName: report.orgName,
        reportId: report.reportId,
        domain: report.domain,
        beginAt: report.begin,
        endAt: report.end,
        policy: report.policy,
        receivedAt: ctx.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ reportId: dmarcReports.reportId });
    const summary = { orgName: report.orgName, reportId: report.reportId, records: report.records.length };
    if (inserted.length === 0) return { status: "duplicate", ...summary };
    if (report.records.length > 0) {
      await tx.insert(dmarcRecords).values(
        report.records.map((record, rowIndex) => ({
          orgName: report.orgName,
          reportId: report.reportId,
          rowIndex,
          sourceIp: record.sourceIp,
          messageCount: record.count,
          disposition: record.disposition,
          dkim: record.dkim,
          spf: record.spf,
          passed: record.passed,
          headerFrom: record.headerFrom,
        })),
      );
    }
    return { status: "stored", ...summary };
  });
}

/**
 * Parses report bytes (XML, `.gz` or `.zip`) and stores the report once: the one call an app makes per attachment.
 * An unreadable or invalid attachment is an error value; a database failure throws.
 */
export async function ingestDmarcReport(
  ctx: DeliverabilityContext,
  bytes: Uint8Array,
  options: ParseDmarcReportOptions = {},
): Promise<Result<StoredDmarcReport, DmarcReportErrorCode>> {
  const parsed = parseDmarcReport(bytes, options);
  if (!parsed.ok) return err(parsed.error);
  return ok(await storeDmarcReport(ctx, parsed.value));
}

export interface DmarcFailingSource {
  readonly sourceIp: string;
  /** Messages from this source that failed DMARC that day. */
  readonly messages: number;
  readonly headerFrom: string;
}

export interface DmarcDay {
  /** The UTC day the reports' periods begin on, `YYYY-MM-DD` (reporters cut their periods at UTC midnight). */
  readonly day: string;
  readonly messages: number;
  readonly passed: number;
  /** `passed / messages`; null without messages. */
  readonly passRate: number | null;
  /** The sources that failed, most messages first. */
  readonly failingSources: readonly DmarcFailingSource[];
}

export interface DmarcSummaryOptions {
  /** Reports whose period begins at or after this time. */
  readonly from: Date;
  /** ...and before this time. */
  readonly to: Date;
  /** Only reports about this domain (the published policy's). */
  readonly domain?: string;
  /** Failing sources listed per day; default 10. */
  readonly maxFailingSources?: number;
}

/** The daily pass rate and failing sources of the stored reports. Throws on a database failure. */
export async function getDmarcSummary(ctx: Pick<DeliverabilityContext, "db">, options: DmarcSummaryOptions): Promise<DmarcDay[]> {
  const day = sql<string>`to_char(${dmarcReports.beginAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const where = and(
    gte(dmarcReports.beginAt, options.from),
    lt(dmarcReports.beginAt, options.to),
    options.domain === undefined ? undefined : sql`${dmarcReports.domain} = ${options.domain.toLowerCase()}`,
  );
  const rows = await ctx.db
    .select({
      day,
      sourceIp: dmarcRecords.sourceIp,
      headerFrom: dmarcRecords.headerFrom,
      passed: dmarcRecords.passed,
      messages: sql<number>`sum(${dmarcRecords.messageCount})::int`,
    })
    .from(dmarcRecords)
    .innerJoin(dmarcReports, sql`${dmarcReports.orgName} = ${dmarcRecords.orgName} and ${dmarcReports.reportId} = ${dmarcRecords.reportId}`)
    .where(where)
    .groupBy(day, dmarcRecords.sourceIp, dmarcRecords.headerFrom, dmarcRecords.passed);
  const days = new Map<string, { messages: number; passed: number; failing: DmarcFailingSource[] }>();
  for (const row of rows) {
    const entry = days.get(row.day) ?? { messages: 0, passed: 0, failing: [] };
    entry.messages += row.messages;
    if (row.passed) entry.passed += row.messages;
    else if (row.messages > 0) entry.failing.push({ sourceIp: row.sourceIp, messages: row.messages, headerFrom: row.headerFrom });
    days.set(row.day, entry);
  }
  const maxSources = options.maxFailingSources ?? 10;
  return [...days.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entry]) => ({
      day: key,
      messages: entry.messages,
      passed: entry.passed,
      passRate: entry.messages === 0 ? null : entry.passed / entry.messages,
      failingSources: entry.failing.sort((left, right) => right.messages - left.messages || left.sourceIp.localeCompare(right.sourceIp)).slice(0, maxSources),
    }));
}
