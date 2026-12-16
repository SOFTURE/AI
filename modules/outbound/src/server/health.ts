// The module's readiness probe for `GET /api/health` of `@softure-ai/ops`: the queue, the replies and the cursors
// exist and answer, i.e. `softure migrate` ran. It reads no rows.
import { ok, type HealthCheck } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { sql } from "drizzle-orm";

export const checkOutboundTables: HealthCheck = async (context) => {
  // Core types `db` as unknown; the health route passes the @softure-ai/db handle.
  const db = context.db as Queryable;
  await db.execute(sql`select 1 from outbound.messages limit 0`);
  await db.execute(sql`select 1 from outbound.replies limit 0`);
  await db.execute(sql`select 1 from outbound.cursors limit 0`);
  return ok();
};
