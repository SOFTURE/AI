/**
 * A benchmark seeds many rows and changes an account, so it refuses any database that is not a Postgres on this
 * machine. A wrong `DATABASE_URL` fails here, before the first statement. No message holds the URL: it carries a
 * password.
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const POSTGRES_URL = /^postgres(ql)?:\/\//;

export type LocalPostgresCheck =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly reason: string };

/** Whether `databaseUrl` names a Postgres on a local host; a `nodeEnv` of `production` refuses whatever the URL. */
export function checkLocalPostgres(databaseUrl: string | undefined, nodeEnv: string | undefined): LocalPostgresCheck {
  if (nodeEnv === "production") return { ok: false, reason: "NODE_ENV is production: a benchmark never runs there." };
  if (databaseUrl === undefined || databaseUrl === "") return { ok: false, reason: "DATABASE_URL is not set." };
  if (!POSTGRES_URL.test(databaseUrl)) {
    return { ok: false, reason: "DATABASE_URL is not postgres:// or postgresql://: a benchmark counts statements on node-postgres." };
  }
  let host: string;
  try {
    host = new URL(databaseUrl).hostname;
  } catch {
    return { ok: false, reason: "DATABASE_URL is not a valid URL." };
  }
  if (!LOCAL_HOSTS.has(host)) {
    return { ok: false, reason: `DATABASE_URL points at "${host}": a benchmark runs only against a local Postgres.` };
  }
  return { ok: true, url: databaseUrl };
}

/** The checked URL, or an error that says why the database was refused. */
export function assertLocalPostgres(
  databaseUrl: string | undefined = process.env.DATABASE_URL,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): string {
  const check = checkLocalPostgres(databaseUrl, nodeEnv);
  if (!check.ok) throw new Error(`Benchmark database refused: ${check.reason}`);
  return check.url;
}
