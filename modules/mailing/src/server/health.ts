// The module's readiness probe for `GET /api/health` of `@softure-ai/ops`: the suppression list, the campaigns, the
// delivery ledger, the deliverability tables and the one-to-one tables exist and answer, i.e. `softure migrate` ran. It
// reads no rows.
import { ok, type HealthCheck } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { sql } from "drizzle-orm";

export const checkMailingTables: HealthCheck = async (context) => {
  // Core types `db` as unknown; the health route passes the @softure-ai/db handle.
  const db = context.db as Queryable;
  await db.execute(sql`select 1 from mailing.suppressions limit 0`);
  await db.execute(sql`select 1 from mailing.campaigns limit 0`);
  await db.execute(sql`select 1 from mailing.deliveries limit 0`);
  await db.execute(sql`select 1 from mailing.dmarc_reports limit 0`);
  await db.execute(sql`select 1 from mailing.deliverability_events limit 0`);
  await db.execute(sql`select 1 from mailing.deliverability_checks limit 0`);
  await db.execute(sql`select 1 from mailing.outreach_messages limit 0`);
  await db.execute(sql`select 1 from mailing.outreach_replies limit 0`);
  await db.execute(sql`select 1 from mailing.outreach_syncs limit 0`);
  return ok();
};
