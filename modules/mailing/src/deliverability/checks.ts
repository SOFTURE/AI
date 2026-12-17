// The stored health checks: the latest state of every check `refreshDeliverability` runs, for the admin section and
// for the change detection that raises alerts. A check id names its area and subject:
// `dns:<domain>:spf|dkim|dmarc`, `blocklist:<list>:<target>`, `rate:<group>:bounce|complaint|reply`,
// `dmarc:<domain>:pass-rate`.
import type { Queryable } from "@softure-ai/db";
import { asc, sql } from "drizzle-orm";
import { deliverabilityChecks, type CheckStatus } from "../schema.js";

export type { CheckStatus } from "../schema.js";

export type DeliverabilityCheckArea = "dns" | "blocklist" | "rate" | "dmarc";

export interface DeliverabilityCheck {
  readonly checkId: string;
  readonly area: DeliverabilityCheckArea;
  /** The domain, IP, list or group the check is about, e.g. `mail.example.com` or `spamhaus-zen:192.0.2.1`. */
  readonly subject: string;
  /** What was checked: `spf`, `listed`, `bounce`, `pass-rate`, ... */
  readonly name: string;
  readonly status: CheckStatus;
  /** A short machine-readable reason, e.g. `listed`, `monitor-only`, `rate`. */
  readonly finding: string;
  /** A rate's measured value (0 to 1), else null. */
  readonly value: number | null;
  /** A rate's sample, else null. */
  readonly sample: number | null;
  readonly checkedAt: Date;
  /** When the status last changed. */
  readonly changedAt: Date;
}

/** The parts of a check id; `blocklist:<list>:<target>` keeps the target (an IPv6 address has colons) whole. */
export function readCheckId(checkId: string): Pick<DeliverabilityCheck, "area" | "subject" | "name"> {
  const [area = "", ...rest] = checkId.split(":");
  if (area === "blocklist") {
    const [list = "", ...target] = rest;
    return { area, subject: target.join(":"), name: list };
  }
  const name = rest.pop() ?? "";
  return { area: area === "dns" || area === "rate" || area === "dmarc" ? area : "dns", subject: rest.join(":"), name };
}

const STATUS_ORDER: Readonly<Record<CheckStatus, number>> = { bad: 0, warn: 1, unknown: 2, ok: 3, "n/a": 4 };

/** Every stored check, the worst first, then by id. Throws on a database failure. */
export async function listDeliverabilityChecks(ctx: { readonly db: Queryable }): Promise<DeliverabilityCheck[]> {
  const rows = await ctx.db.select().from(deliverabilityChecks).orderBy(asc(deliverabilityChecks.checkId));
  return rows
    .map((row) => ({ ...row, ...readCheckId(row.checkId) }))
    .sort((left, right) => STATUS_ORDER[left.status] - STATUS_ORDER[right.status] || left.checkId.localeCompare(right.checkId));
}

/** Removes every stored check whose id is not in `keep` (a sender domain or IP the app dropped). Resolves the count. */
export async function pruneDeliverabilityChecks(ctx: { readonly db: Queryable }, keep: readonly string[]): Promise<number> {
  const rows = await ctx.db
    .delete(deliverabilityChecks)
    .where(keep.length === 0 ? sql`true` : sql`${deliverabilityChecks.checkId} not in (${sql.join(keep.map((id) => sql`${id}`), sql`, `)})`)
    .returning({ checkId: deliverabilityChecks.checkId });
  return rows.length;
}
