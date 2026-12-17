// Send, bounce, reply and complaint counts per local day and recipient provider group. Sends are the ledger's `sent`
// rows the module made (imported history is left out); bounces, replies and complaints are the events the app
// reported, counted on the day they happened. A rate divides the events of a period by its sends.
import type { Queryable } from "@softure-ai/db";
import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { deliverabilityEvents, deliveries } from "../schema.js";

/** The group of ledger rows written before groups were stored. */
export const UNGROUPED = "unknown";

export interface DeliverabilityCounts {
  readonly sent: number;
  readonly bounces: number;
  readonly hardBounces: number;
  readonly replies: number;
  readonly complaints: number;
}

export interface DeliverabilityDay extends DeliverabilityCounts {
  /** The local day, `YYYY-MM-DD`, in `timeZone`. */
  readonly day: string;
  readonly group: string;
}

export interface DeliverabilityRates {
  /** Bounces per send; null without sends. */
  readonly bounceRate: number | null;
  readonly replyRate: number | null;
  readonly complaintRate: number | null;
}

export interface DeliverabilityCountsOptions {
  /** From this time (inclusive). */
  readonly from: Date;
  /** To this time (exclusive). */
  readonly to: Date;
  /** The zone days are cut in; default the app's `timezone`. */
  readonly timeZone?: string;
}

const EMPTY: DeliverabilityCounts = { sent: 0, bounces: 0, hardBounces: 0, replies: 0, complaints: 0 };

/** Counts per day and group, sorted by day then group. Throws on a database failure. */
export async function getDeliverabilityCounts(
  ctx: { readonly db: Queryable; readonly config: { readonly timezone: string } },
  options: DeliverabilityCountsOptions,
): Promise<DeliverabilityDay[]> {
  const timeZone = options.timeZone ?? ctx.config.timezone;
  const sendDay = sql<string>`to_char(${deliveries.finishedAt} at time zone ${timeZone}, 'YYYY-MM-DD')`;
  const sendGroup = sql<string>`coalesce(${deliveries.recipientGroup}, ${UNGROUPED})`;
  const eventDay = sql<string>`to_char(${deliverabilityEvents.occurredAt} at time zone ${timeZone}, 'YYYY-MM-DD')`;
  const [sends, events] = await Promise.all([
    ctx.db
      .select({ day: sendDay, group: sendGroup, sent: sql<number>`count(*)::int` })
      .from(deliveries)
      .where(and(eq(deliveries.status, "sent"), isNull(deliveries.importedAt), gte(deliveries.finishedAt, options.from), lt(deliveries.finishedAt, options.to)))
      // By position: the time zone is a parameter, so the same expression in GROUP BY would be a different one.
      .groupBy(sql`1`, sql`2`),
    ctx.db
      .select({
        day: eventDay,
        group: deliverabilityEvents.recipientGroup,
        bounces: sql<number>`count(*) filter (where ${deliverabilityEvents.kind} = 'bounce')::int`,
        hardBounces: sql<number>`count(*) filter (where ${deliverabilityEvents.bounceType} = 'hard')::int`,
        replies: sql<number>`count(*) filter (where ${deliverabilityEvents.kind} = 'reply')::int`,
        complaints: sql<number>`count(*) filter (where ${deliverabilityEvents.kind} = 'complaint')::int`,
      })
      .from(deliverabilityEvents)
      .where(and(gte(deliverabilityEvents.occurredAt, options.from), lt(deliverabilityEvents.occurredAt, options.to)))
      .groupBy(sql`1`, sql`2`),
  ]);
  const rows = new Map<string, DeliverabilityDay>();
  const entry = (day: string, group: string): DeliverabilityDay => rows.get(`${day}|${group}`) ?? { day, group, ...EMPTY };
  for (const row of sends) rows.set(`${row.day}|${row.group}`, { ...entry(row.day, row.group), sent: row.sent });
  for (const row of events) {
    const current = entry(row.day, row.group);
    rows.set(`${row.day}|${row.group}`, { ...current, bounces: row.bounces, hardBounces: row.hardBounces, replies: row.replies, complaints: row.complaints });
  }
  return [...rows.values()].sort((left, right) => left.day.localeCompare(right.day) || left.group.localeCompare(right.group));
}

/** Sums counts, e.g. a week of days, or every group of a day. */
export function sumCounts(rows: readonly DeliverabilityCounts[]): DeliverabilityCounts {
  return rows.reduce<DeliverabilityCounts>(
    (total, row) => ({
      sent: total.sent + row.sent,
      bounces: total.bounces + row.bounces,
      hardBounces: total.hardBounces + row.hardBounces,
      replies: total.replies + row.replies,
      complaints: total.complaints + row.complaints,
    }),
    EMPTY,
  );
}

/** The rates of `counts`; each null without sends. */
export function getRates(counts: DeliverabilityCounts): DeliverabilityRates {
  if (counts.sent === 0) return { bounceRate: null, replyRate: null, complaintRate: null };
  return { bounceRate: counts.bounces / counts.sent, replyRate: counts.replies / counts.sent, complaintRate: counts.complaints / counts.sent };
}
