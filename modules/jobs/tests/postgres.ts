// A real Postgres for the tests that must hold on both drivers. `SOFTURE_TEST_POSTGRES_URL` points at a server where
// the user may create databases (CI's postgres:16 service); every call creates its own database, migrates the jobs
// test app into it and drops it on close. Without the variable the tests skip locally; in CI they must run
// (`isPostgresRequired`).
import { randomBytes } from "node:crypto";
import { createTestClock, type TestClock } from "@softure-ai/core";
import { createDatabase, describeProblem, migrate, type DatabaseHandle } from "@softure-ai/db";
import type { JobsContext } from "@softure-ai/jobs/server";
import { sql } from "drizzle-orm";
import { createConfig, NOW } from "./support.js";

export const POSTGRES_ADMIN_URL: string | undefined = process.env.SOFTURE_TEST_POSTGRES_URL || undefined;

/** CI sets `CI`; there a missing Postgres server is a failure, not a skip. */
export const isPostgresRequired: boolean = process.env.CI !== undefined && process.env.CI !== "";

export interface PostgresJobs {
  readonly ctx: JobsContext;
  readonly clock: TestClock;
  readonly handle: DatabaseHandle;
  /** Closes the pool and drops the database. */
  readonly close: () => Promise<void>;
}

async function runAdminStatement(statement: string): Promise<void> {
  if (POSTGRES_ADMIN_URL === undefined) throw new Error("runAdminStatement: SOFTURE_TEST_POSTGRES_URL is not set");
  const admin = await createDatabase(POSTGRES_ADMIN_URL, { max: 1 });
  try {
    await admin.db.execute(sql.raw(statement));
  } finally {
    await admin.close();
  }
}

/** A migrated database of its own on the Postgres server, with the jobs test app's modules. */
export async function createPostgresJobs(): Promise<PostgresJobs> {
  if (POSTGRES_ADMIN_URL === undefined) throw new Error("createPostgresJobs: SOFTURE_TEST_POSTGRES_URL is not set");
  // Hex only, so it is safe to splice into the statements.
  const name = `softure_jobs_${randomBytes(6).toString("hex")}`;
  await runAdminStatement(`CREATE DATABASE ${name}`);
  const drop = () => runAdminStatement(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  const url = new URL(POSTGRES_ADMIN_URL);
  url.pathname = `/${name}`;
  const config = createConfig();
  const handle = await createDatabase(url.href, { max: 2 });
  try {
    if (handle.kind !== "postgres") throw new Error("createPostgresJobs: SOFTURE_TEST_POSTGRES_URL is not a Postgres URL");
    const migrated = await migrate(handle, { modules: config.modules });
    if (!migrated.ok) throw new Error(`createPostgresJobs: migrations failed:\n${migrated.problems.map(describeProblem).join("\n")}`);
    const clock = createTestClock(NOW);
    return {
      ctx: { db: handle.db, clock, config },
      clock,
      handle,
      close: async () => {
        await handle.close();
        await drop();
      },
    };
  } catch (error) {
    await handle.close();
    await drop();
    throw error;
  }
}
