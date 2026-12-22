// The report's read-only role (issue #1876) on a real Postgres: a fresh database and role per test on the server in
// SOFTURE_TEST_POSTGRES_URL (the CI service; locally the cases skip without it, as in db-cli.test.ts).
import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readReportRoleStatements } from "./report-role-sql.js";

const ADMIN_URL = process.env.SOFTURE_TEST_POSTGRES_URL || undefined;

let databaseName: string;
let reportRole: string;
let appRole: string;
let admin: pg.Client;

function getDatabaseUrl(): string {
  const url = new URL(ADMIN_URL ?? "");
  url.pathname = `/${databaseName}`;
  return url.toString();
}

/** A connection to the test database: the superuser's, or one deploy.sh's report would open (role and read-only set). */
async function connect(options?: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: getDatabaseUrl(), ...(options === undefined ? {} : { options }) });
  await client.connect();
  return client;
}

/** deploy.sh's role step: the heredoc's statements as the superuser, one by one as psql runs them, the role name in softure.report_role. */
async function prepareReportRole(role: string): Promise<void> {
  const client = await connect(`-c softure.report_role=${role}`);
  try {
    for (const statement of readReportRoleStatements()) await client.query(statement);
  } finally {
    await client.end();
  }
}

/** The report as deploy.sh runs it: one transaction, read-only by default, as the report role. */
async function runReport(sql: string, role = reportRole): Promise<unknown[]> {
  const client = await connect(`-c default_transaction_read_only=on -c role=${role}`);
  try {
    const result = await client.query(`BEGIN;\n${sql}\nCOMMIT;`);
    const results: pg.QueryResult[] = Array.isArray(result) ? result : [result];
    return results.flatMap((entry): unknown[] => entry.rows as unknown[]);
  } finally {
    await client.end();
  }
}

async function countNotes(): Promise<number> {
  const result = await admin.query<{ count: string }>("SELECT count(*) FROM app.notes");
  return Number(result.rows[0]?.count);
}

describe.skipIf(!ADMIN_URL)("deploy.sh report role on Postgres (issue #1876)", () => {
  beforeEach(async () => {
    const suffix = randomBytes(4).toString("hex");
    databaseName = `report_${suffix}`;
    reportRole = `report_${suffix}`;
    appRole = `app_${suffix}`;
    const server = new pg.Client({ connectionString: ADMIN_URL });
    await server.connect();
    try {
      await server.query(`CREATE DATABASE ${databaseName}`);
      await server.query(`CREATE ROLE ${appRole} LOGIN PASSWORD 'pw'`);
    } finally {
      await server.end();
    }
    admin = await connect();
    await admin.query(`CREATE SCHEMA app;
      CREATE TABLE app.notes (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, body text NOT NULL);
      INSERT INTO app.notes (body) VALUES ('first');
      GRANT USAGE ON SCHEMA app TO ${appRole};
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO ${appRole};`);
  });

  afterEach(async () => {
    await admin.end();
    const server = new pg.Client({ connectionString: ADMIN_URL });
    await server.connect();
    try {
      await server.query(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
      await server.query(`DROP ROLE IF EXISTS ${reportRole}`);
      await server.query(`DROP ROLE IF EXISTS ${appRole}`);
    } finally {
      await server.end();
    }
  });

  it("creates a role that reads every schema's tables, including tables created after an earlier report", async () => {
    await prepareReportRole(reportRole);
    expect(await runReport("SELECT body FROM app.notes;")).toEqual([{ body: "first" }]);
    await admin.query("CREATE SCHEMA later; CREATE TABLE later.items (name text); INSERT INTO later.items VALUES ('x');");
    await prepareReportRole(reportRole);
    expect(await runReport("SELECT name FROM later.items;")).toEqual([{ name: "x" }]);
  });

  it.each([
    ["switches the transaction to read-write", "SET TRANSACTION READ WRITE;\nINSERT INTO app.notes (body) VALUES ('x');"],
    [
      "ends the transaction and turns the setting off",
      "COMMIT;\nSET default_transaction_read_only = off;\nBEGIN READ WRITE;\nDELETE FROM app.notes;",
    ],
    ["moves a sequence", "SET TRANSACTION READ WRITE;\nSELECT nextval('app.notes_id_seq');"],
  ])("refuses a file that %s and changes no row", async (_name, sql) => {
    await prepareReportRole(reportRole);
    await expect(runReport(sql)).rejects.toThrow(/permission denied/);
    expect(await countNotes()).toBe(1);
  });

  it.each([
    ["is a member of the app role without inheriting it", (role: string) => `ALTER ROLE ${role} NOINHERIT; GRANT ${appRole} TO ${role};`],
    ["may update one column", (role: string) => `GRANT UPDATE (body) ON app.notes TO ${role};`],
    ["may create triggers", (role: string) => `GRANT TRIGGER ON app.notes TO ${role};`],
    ["may reference a table", (role: string) => `GRANT REFERENCES ON app.notes TO ${role};`],
    ["may move a sequence", (role: string) => `GRANT UPDATE ON SEQUENCE app.notes_id_seq TO ${role};`],
    ["may take a sequence's next value", (role: string) => `GRANT USAGE ON SEQUENCE app.notes_id_seq TO ${role};`],
  ])("refuses a named role that %s", async (_name, grant) => {
    await admin.query(`CREATE ROLE ${reportRole} LOGIN; GRANT USAGE ON SCHEMA app TO ${reportRole}; ${grant(reportRole)}`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} can change data`);
  });

  it.each([
    ["any role may create in public (the Postgres 13 and 14 default)", () => "GRANT CREATE ON SCHEMA public TO PUBLIC;", "may create objects in schema public"],
    ["the role may create in an app schema", (role: string) => `GRANT CREATE ON SCHEMA app TO ${role};`, "may create objects in schema app"],
    ["the role may create schemas", (role: string) => `GRANT CREATE ON DATABASE ${databaseName} TO ${role};`, "may create schemas"],
    [
      "the role owns a function",
      (role: string) => `CREATE FUNCTION app.answer() RETURNS int LANGUAGE sql AS 'SELECT 42'; ALTER FUNCTION app.answer() OWNER TO ${role};`,
      "can change data",
    ],
    ["the role owns a type", (role: string) => `CREATE TYPE app.mood AS ENUM ('ok'); ALTER TYPE app.mood OWNER TO ${role};`, "can change data"],
  ])("refuses a named role when %s", async (_name, grant, message) => {
    await admin.query(`CREATE ROLE ${reportRole} LOGIN; ${grant(reportRole)}`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} ${message}`);
  });

  it.each([
    ["a collation", (role: string) => `CREATE COLLATION app.plain (provider = libc, locale = 'C'); ALTER COLLATION app.plain OWNER TO ${role};`],
  ])("refuses a named role that owns %s", async (_name, grant) => {
    await admin.query(`CREATE ROLE ${reportRole} LOGIN; ${grant(reportRole)}`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} can change data`);
  });

  it.each([
    ["may write a large object", (role: string) => `SELECT lo_create(4243); GRANT UPDATE ON LARGE OBJECT 4243 TO ${role};`],
    ["may write a large object through PUBLIC", () => "SELECT lo_create(4244); GRANT UPDATE ON LARGE OBJECT 4244 TO PUBLIC;"],
    [
      "may use a foreign server",
      (role: string) => `CREATE FOREIGN DATA WRAPPER wrapper_${role}; CREATE SERVER server_${role} FOREIGN DATA WRAPPER wrapper_${role};
        GRANT USAGE ON FOREIGN SERVER server_${role} TO ${role};`,
    ],
    [
      "may use a foreign data wrapper",
      (role: string) => `CREATE FOREIGN DATA WRAPPER wrapper_${role}; GRANT USAGE ON FOREIGN DATA WRAPPER wrapper_${role} TO ${role};`,
    ],
    [
      "has a user mapping through PUBLIC",
      (role: string) => `CREATE FOREIGN DATA WRAPPER wrapper_${role}; CREATE SERVER server_${role} FOREIGN DATA WRAPPER wrapper_${role};
        CREATE USER MAPPING FOR PUBLIC SERVER server_${role} OPTIONS (user 'x');`,
    ],
  ])("refuses a named role that %s", async (_name, grant) => {
    await admin.query(`CREATE ROLE ${reportRole} LOGIN; ${grant(reportRole)}`);
    try {
      await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} can change data`);
    } finally {
      await admin.query(`DROP FOREIGN DATA WRAPPER IF EXISTS wrapper_${reportRole} CASCADE`);
    }
  });

  it.each([
    ["the role", () => reportRole],
    ["PUBLIC", () => "PUBLIC"],
  ])("refuses a parameter grant to %s", async (_name, grantee) => {
    await admin.query(`CREATE ROLE ${reportRole} LOGIN; GRANT SET ON PARAMETER lo_compat_privileges TO ${grantee()}`);
    try {
      await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} can change data`);
    } finally {
      await admin.query(`REVOKE SET ON PARAMETER lo_compat_privileges FROM ${grantee()}`);
    }
  });

  it("refuses a database where lo_compat_privileges is on", async () => {
    await admin.query(`ALTER DATABASE ${databaseName} SET lo_compat_privileges = on`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`lo_compat_privileges is on, so the report role ${reportRole}`);
  });

  it("removes a large object an earlier report made, so the next report runs", async () => {
    await prepareReportRole(reportRole);
    await runReport("COMMIT;\nSET default_transaction_read_only = off;\nBEGIN READ WRITE;\nSELECT lo_create(0);");
    await prepareReportRole(reportRole);
    expect(await runReport("SELECT body FROM app.notes;")).toEqual([{ body: "first" }]);
    const owned = await admin.query(`SELECT 1 FROM pg_largeobject_metadata JOIN pg_roles ON pg_roles.oid = lomowner WHERE rolname = '${reportRole}'`);
    expect(owned.rowCount).toBe(0);
  });

  it("clears a password and role settings an earlier report set", async () => {
    await prepareReportRole(reportRole);
    await admin.query(`ALTER ROLE ${reportRole} PASSWORD 'secret'; ALTER ROLE ${reportRole} SET work_mem = '8MB';
      ALTER ROLE ${reportRole} IN DATABASE ${databaseName} SET work_mem = '16MB';`);
    await prepareReportRole(reportRole);
    const role = await admin.query<{ rolpassword: string | null }>(`SELECT rolpassword FROM pg_authid WHERE rolname = '${reportRole}'`);
    expect(role.rows).toEqual([{ rolpassword: null }]);
    const settings = await admin.query(
      `SELECT 1 FROM pg_db_role_setting JOIN pg_roles ON pg_roles.oid = setrole WHERE rolname = '${reportRole}'`,
    );
    expect(settings.rowCount).toBe(0);
  });

  it("leaves a role deploy did not create as it is and refuses it when it owns a large object", async () => {
    await admin.query(`CREATE ROLE ${reportRole} LOGIN; SELECT lo_create(4245); ALTER LARGE OBJECT 4245 OWNER TO ${reportRole};`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} can change data`);
    const kept = await admin.query("SELECT 1 FROM pg_largeobject_metadata WHERE oid = 4245");
    expect(kept.rowCount).toBe(1);
  });

  it("refuses a role deploy did not create when it has a password, and keeps the password", async () => {
    await admin.query(`CREATE ROLE ${reportRole} LOGIN PASSWORD 'kept'`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} has a password and was not created by deploy`);
    const role = await admin.query<{ rolpassword: string | null }>(`SELECT rolpassword FROM pg_authid WHERE rolname = '${reportRole}'`);
    expect(role.rows[0]?.rolpassword).not.toBeNull();
  });

  it("adopts a clean softure_report an earlier deploy created, then clears a password a report set", async () => {
    try {
      await admin.query("CREATE ROLE softure_report LOGIN");
      await prepareReportRole("softure_report");
      await admin.query("ALTER ROLE softure_report PASSWORD 'secret'");
      await prepareReportRole("softure_report");
      const role = await admin.query<{ rolpassword: string | null }>("SELECT rolpassword FROM pg_authid WHERE rolname = 'softure_report'");
      expect(role.rows).toEqual([{ rolpassword: null }]);
    } finally {
      await admin.query("DROP OWNED BY softure_report; DROP ROLE IF EXISTS softure_report");
    }
  });

  it("refuses lo_compat_privileges set to a prefix Postgres reads as on", async () => {
    await admin.query(`ALTER DATABASE ${databaseName} SET lo_compat_privileges = 'ye';
      ALTER ROLE CURRENT_USER IN DATABASE ${databaseName} SET lo_compat_privileges = off;`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`lo_compat_privileges is on, so the report role ${reportRole}`);
  });

  it("names default privileges a report set and still clears the password it set", async () => {
    await prepareReportRole(reportRole);
    await admin.query(`ALTER ROLE ${reportRole} PASSWORD 'secret';
      ALTER DEFAULT PRIVILEGES FOR ROLE ${reportRole} GRANT SELECT ON TABLES TO PUBLIC;`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} has default privileges of its own`);
    const role = await admin.query<{ rolpassword: string | null }>(`SELECT rolpassword FROM pg_authid WHERE rolname = '${reportRole}'`);
    expect(role.rows).toEqual([{ rolpassword: null }]);
    await admin.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${reportRole} REVOKE SELECT ON TABLES FROM PUBLIC`);
  });

  it("refuses lo_compat_privileges on for a report session even when the superuser's own setting turns it off", async () => {
    await admin.query(`ALTER DATABASE ${databaseName} SET lo_compat_privileges = on;
      ALTER ROLE CURRENT_USER IN DATABASE ${databaseName} SET lo_compat_privileges = off;`);
    await expect(prepareReportRole(reportRole)).rejects.toThrow(`lo_compat_privileges is on, so the report role ${reportRole}`);
  });

  it("refuses a named role that owns another database", async () => {
    const otherDatabase = `${databaseName}_other`;
    await admin.query(`CREATE ROLE ${reportRole} LOGIN`);
    await admin.query(`CREATE DATABASE ${otherDatabase} OWNER ${reportRole}`);
    try {
      await expect(prepareReportRole(reportRole)).rejects.toThrow(`the report role ${reportRole} can change data`);
    } finally {
      await admin.query(`DROP DATABASE ${otherDatabase}`);
    }
  });

  it("keeps the case of a role name with capital letters", async () => {
    const mixedRole = `Report_${reportRole}`;
    try {
      await prepareReportRole(mixedRole);
      expect(await runReport("SELECT body FROM app.notes;", mixedRole)).toEqual([{ body: "first" }]);
      await admin.query(`GRANT TRIGGER ON app.notes TO "${mixedRole}"`);
      await expect(prepareReportRole(mixedRole)).rejects.toThrow(`the report role ${mixedRole} can change data`);
    } finally {
      await admin.query(`DROP OWNED BY "${mixedRole}"; DROP ROLE IF EXISTS "${mixedRole}"`);
    }
  });

  it("refuses a role that can change data and grants it nothing", async () => {
    await expect(prepareReportRole(appRole)).rejects.toThrow(`the report role ${appRole} can change data`);
  });
});
