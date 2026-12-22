// The least-privilege recipe on a real Postgres: `initdb/01-roles.sql`, then `existing-database.sql`, run by psql
// as the superuser the way the README says. Needs SOFTURE_TEST_POSTGRES_URL (a superuser URL; CI sets it) and psql.
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ADMIN_URL = process.env.SOFTURE_TEST_POSTGRES_URL || undefined;
const RECIPES = fileURLToPath(new URL("../recipes/", import.meta.url));
const HAS_PSQL = spawnSync("psql", ["--version"]).status === 0;

interface RecipeDatabase {
  readonly name: string;
  readonly migrator: string;
  readonly app: string;
}

function getDatabaseUrl(database: string, user?: string, password?: string): string {
  if (ADMIN_URL === undefined) {
    throw new Error("getDatabaseUrl: SOFTURE_TEST_POSTGRES_URL is not set");
  }
  const url = new URL(ADMIN_URL);
  url.pathname = `/${database}`;
  if (user !== undefined) {
    url.username = user;
    url.password = password ?? "";
  }
  return url.href;
}

function runPsql(url: string, args: readonly string[], env: NodeJS.ProcessEnv = {}): string {
  return execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", url, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function runPsqlStatus(url: string, sql: string): { readonly status: number | null; readonly stderr: string } {
  const result = spawnSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", url, "-c", sql], {
    encoding: "utf8",
  });
  return { status: result.status, stderr: result.stderr };
}

const PASSWORD = "recipe-test-password";

describe.skipIf(ADMIN_URL === undefined || !HAS_PSQL)("existing-database.sql", () => {
  // Roles are cluster-wide, so each run uses its own names and drops them afterwards.
  const suffix = randomBytes(4).toString("hex");
  const target: RecipeDatabase = {
    name: `softure_recipe_${suffix}`,
    migrator: `softure_migrator_${suffix}`,
    app: `softure_app_${suffix}`,
  };
  let url = "";

  beforeAll(() => {
    const admin = getDatabaseUrl("postgres");
    runPsql(admin, ["-c", `CREATE DATABASE ${target.name}`]);
    url = getDatabaseUrl(target.name);
    // A database migrated by the superuser before the roles existed: one module schema with a table.
    runPsql(url, ["-c", "CREATE SCHEMA notes; CREATE TABLE notes.note (id int PRIMARY KEY, title text)"]);
    const env = {
      POSTGRES_DB: target.name,
      SOFTURE_MIGRATOR_ROLE: target.migrator,
      SOFTURE_MIGRATOR_PASSWORD: PASSWORD,
      SOFTURE_APP_ROLE: target.app,
      SOFTURE_APP_PASSWORD: PASSWORD,
      // The app lists only its own ledger schema, as the README's "Existing database" section allows.
      SOFTURE_APP_SCHEMAS: "drizzle",
    };
    runPsql(url, ["-f", `${RECIPES}initdb/01-roles.sql`], env);
    runPsql(url, ["-f", `${RECIPES}existing-database.sql`], env);
  });

  afterAll(() => {
    const admin = getDatabaseUrl("postgres");
    runPsql(admin, ["-c", `DROP DATABASE IF EXISTS ${target.name} WITH (FORCE)`]);
    runPsql(admin, ["-c", `DROP ROLE IF EXISTS ${target.migrator}; DROP ROLE IF EXISTS ${target.app}`]);
  });

  it("hands the module schema and its table to the migrator", () => {
    const owners = runPsql(url, [
      "-c",
      "SELECT n.nspowner::regrole || ' ' || c.relowner::regrole FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'notes' AND c.relname = 'note'",
    ]);
    expect(owners.trim()).toBe(`${target.migrator} ${target.migrator}`);
  });

  it("keeps the event trigger function with the superuser when public is not an app schema", () => {
    const owner = runPsql(url, [
      "-c",
      "SELECT p.proowner::regrole FROM pg_proc p WHERE p.oid = 'public.softure_keep_ledgers_read_only()'::regprocedure",
    ]);
    const superuser = runPsql(url, ["-c", "SELECT current_user"]);
    expect(owner.trim()).toBe(superuser.trim());
  });

  it("leaves no event trigger function owned by a role that is not a superuser", () => {
    const owners = runPsql(url, [
      "-c",
      "SELECT count(*) FROM pg_event_trigger e JOIN pg_proc p ON p.oid = e.evtfoid JOIN pg_roles r ON r.oid = p.proowner WHERE NOT r.rolsuper",
    ]);
    expect(owners.trim()).toBe("0");
  });

  it("refuses the migrator a replacement of the event trigger function", () => {
    const migratorUrl = getDatabaseUrl(target.name, target.migrator, PASSWORD);
    const result = runPsqlStatus(
      migratorUrl,
      "CREATE OR REPLACE FUNCTION public.softure_keep_ledgers_read_only() RETURNS event_trigger LANGUAGE plpgsql AS $$ BEGIN END $$",
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("must be owner of function softure_keep_ledgers_read_only");
  });
});
