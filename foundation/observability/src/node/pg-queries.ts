import { createRequire } from "node:module";
import { join } from "node:path";

import { context, SpanStatusCode, type Exception, type MeterProvider, type Span, type TracerProvider } from "@opentelemetry/api";
import { PgInstrumentation, type PgInstrumentationConfig } from "@opentelemetry/instrumentation-pg";

/** The longest statement text a span keeps; a longer one is cut and ends with `…`. */
export const MAX_QUERY_TEXT_LENGTH = 2_000;

export type QuerySummary = {
  /** The statement's first keyword in upper case (`SELECT`), or `QUERY` for an empty text. */
  operation: string;
  /** The first table the statement reads or writes, without quotes (`reels`, `jobs.jobs`). */
  collection?: string;
  /** `db.query.summary`: the operation and the table (`SELECT reels`), or the operation alone. */
  summary: string;
};

// One alternative per token, tried left to right at each position: a quoted identifier (kept), a comment (dropped), a
// dollar-quoted, escape or plain string literal, or a number not inside a word or after `$` (a placeholder).
const TOKEN =
  /"(?:[^"]|"")*"?|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?(?:\$\1\$|$)|\b[eE]'(?:[^'\\]|\\[\s\S]|'')*'?|'(?:[^']|'')*'?|(?<![\w$.])\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/g;

const IDENTIFIER = String.raw`(?:"(?:[^"]|"")+"|[A-Za-z_][A-Za-z0-9_$]*)`;
const TABLE = new RegExp(String.raw`\b(?:from|into|update|join)\s+(${IDENTIFIER}(?:\.${IDENTIFIER})?)`, "i");

/**
 * The statement with every literal replaced by `?` and every comment removed: string, escape-string and
 * dollar-quoted literals and numbers. Quoted identifiers and `$1` placeholders stay, so the text still says which
 * columns and tables a query reads, never with which values. An unterminated literal is replaced up to the end.
 */
export function scrubQueryText(text: string): string {
  const scrubbed = text
    .replace(TOKEN, (token) => {
      if (token.startsWith('"')) return token;
      if (token.startsWith("--") || token.startsWith("/*")) return " ";
      return "?";
    })
    .replace(/\s+/g, " ")
    .trim();
  return scrubbed.length <= MAX_QUERY_TEXT_LENGTH ? scrubbed : `${scrubbed.slice(0, MAX_QUERY_TEXT_LENGTH - 1)}…`;
}

/** The operation and the first table of a statement, read from its scrubbed text. */
export function summarizeQuery(text: string): QuerySummary {
  const scrubbed = scrubQueryText(text);
  const operation = /^[A-Za-z]+/.exec(scrubbed)?.[0].toUpperCase() ?? "QUERY";
  const table = TABLE.exec(scrubbed)?.[1];
  if (table === undefined) {
    return { operation, summary: operation };
  }
  const collection = table.replace(/"((?:[^"]|"")+)"/g, (_match, name: string) => name.replace(/""/g, '"'));
  return { operation, collection, summary: `${operation} ${collection}` };
}

/** Replaces what instrumentation-pg wrote from the raw statement with the scrubbed text and its summary. */
export function describeQuerySpan(span: Span, text: string): void {
  const { collection, summary } = summarizeQuery(text);
  span.updateName(summary);
  span.setAttribute("db.query.text", scrubQueryText(text));
  span.setAttribute("db.query.summary", summary);
  if (collection !== undefined) {
    span.setAttribute("db.collection.name", collection);
  }
}

// instrumentation-pg records an exception as `PostgreSQL error of type '<name>' occurred (code: <SQLSTATE>)`.
const SQLSTATE = /\(code: ([0-9A-Z]{5})\)/;

/**
 * Keeps a failed query's span status free of the server's message, which can quote a value the query was given:
 * instrumentation-pg writes the driver's raw message there. The status says only `PostgreSQL error (code: <SQLSTATE>)`,
 * the code taken from the exception the instrumentation records first (which it already writes without the message),
 * or `UNKNOWN`.
 */
export function keepQueryErrorStatusSafe(span: Span): void {
  let code = "UNKNOWN";
  const recordException = span.recordException.bind(span);
  const setStatus = span.setStatus.bind(span);
  span.recordException = (exception: Exception, time) => {
    const match = typeof exception === "string" ? SQLSTATE.exec(exception) : null;
    code = match?.[1] ?? code;
    recordException(exception, time);
  };
  span.setStatus = (status) =>
    setStatus(
      status.code === SpanStatusCode.ERROR
        ? { code: SpanStatusCode.ERROR, message: `PostgreSQL error (code: ${code})` }
        : status,
    );
}

/**
 * How many rows a query returned (`db.response.returned_rows`): the length of its `rows`, else its `rowCount` (a
 * result without rows), summed over the results of a multi-statement query. An `UPDATE` without `RETURNING` returns
 * none, whatever it changed. `undefined` when the result says nothing.
 */
export function countReturnedRows(result: unknown): number | undefined {
  if (Array.isArray(result)) {
    const counts = result.map(countReturnedRows).filter((count) => count !== undefined);
    return counts.length === 0 ? undefined : counts.reduce((sum, count) => sum + count, 0);
  }
  if (typeof result !== "object" || result === null) return undefined;
  if ("rows" in result && Array.isArray(result.rows)) return result.rows.length;
  if ("rowCount" in result && typeof result.rowCount === "number") return result.rowCount;
  return undefined;
}

const PG_CONFIG: PgInstrumentationConfig = {
  requireParentSpan: true,
  ignoreConnectSpans: true,
  enhancedDatabaseReporting: false,
  requestHook: (span, { query }) => {
    describeQuerySpan(span, query.text);
    keepQueryErrorStatusSafe(span);
  },
  responseHook: (span, { data }) => {
    const rows = countReturnedRows(data);
    if (rows !== undefined) {
      span.setAttribute("db.response.returned_rows", rows);
    }
  },
};

// require-in-the-middle hands `pg` to the first hook that sees it, once per process: a second instance (a restart
// after `shutdown`, a second copy of this package, the next test file in a reused worker) would never patch it. So
// one instance is kept on globalThis and re-enabled.
const PG_INSTRUMENTATION_KEY = Symbol.for("softure.observability.pgInstrumentation");

type GlobalWithPgInstrumentation = typeof globalThis & {
  [PG_INSTRUMENTATION_KEY]?: PgInstrumentation;
};

type PoolConnect = (this: unknown, callback?: unknown) => unknown;
type PoolConnectPatch = (original: PoolConnect) => PoolConnect;
// The instrumentation's own pool `connect` patch: private in its declarations, read by its `pg-pool` module patch each
// time that patch runs.
type PoolConnectPatchOwner = { _getPoolConnectPatch: () => PoolConnectPatch };

const CALLER_CONTEXT_BOUND = Symbol.for("softure.observability.pgPoolConnectBound");

/**
 * Keeps a pooled query in its caller's trace. With `ignoreConnectSpans` the instrumentation hands the callback of
 * `Pool.prototype.connect` on unbound; `pool.query()` takes its client through that callback, and when the pool is
 * busy it runs from another caller's `release()`, in that caller's context. The callback is bound to the caller's
 * context here, inside the instrumentation's own patch, so its wrap and unwrap stay one layer.
 */
function bindPoolConnectToCaller(instrumentation: PgInstrumentation): void {
  const owner = instrumentation as unknown as PoolConnectPatchOwner & { [CALLER_CONTEXT_BOUND]?: true };
  if (owner[CALLER_CONTEXT_BOUND] === true) return;
  const getPatch = owner._getPoolConnectPatch.bind(owner);
  owner._getPoolConnectPatch = () => {
    const patch = getPatch();
    return (original) => {
      const connect = patch(original);
      return function bound(this: unknown, callback?: unknown) {
        return connect.call(this, typeof callback === "function" ? context.bind(context.active(), callback) : callback);
      };
    };
  };
  owner[CALLER_CONTEXT_BOUND] = true;
}

export type PgInstrumentationTarget = {
  tracerProvider: TracerProvider;
  meterProvider: MeterProvider;
};

/**
 * Query spans for the `pg` driver: one client span per query, only under an active span (a traced request or job),
 * always a child of the span that ran the query (also when it waited for a pooled client), without connect spans, named and described by `describeQuerySpan`, with the count of returned rows. Bound values
 * and returned values are never recorded, and a failed query's status names only its SQLSTATE. Returns the
 * function that turns them off again.
 */
export function startPgInstrumentation(target: PgInstrumentationTarget): () => void {
  const global = globalThis as GlobalWithPgInstrumentation;
  const instrumentation = global[PG_INSTRUMENTATION_KEY] ?? new PgInstrumentation({ ...PG_CONFIG, enabled: false });
  global[PG_INSTRUMENTATION_KEY] = instrumentation;
  bindPoolConnectToCaller(instrumentation);
  instrumentation.setConfig(PG_CONFIG);
  instrumentation.setTracerProvider(target.tracerProvider);
  instrumentation.setMeterProvider(target.meterProvider);
  instrumentation.enable();
  return () => {
    instrumentation.disable();
  };
}

/** Whether the app in `directory` can import `pg`; nothing is loaded. */
export function isPgInstalled(directory: string = process.cwd()): boolean {
  try {
    createRequire(join(directory, "package.json")).resolve("pg");
    return true;
  } catch (error) {
    if (isModuleNotFound(error)) return false;
    throw error;
  }
}

type PgModule = { Client?: { prototype?: { query?: { __wrapped?: unknown } } } };

/**
 * Requires `pg` from the app's folder once the instrumentation's hook is in place, so a copy the app imported before
 * the instrumentation started is patched too (the client's prototype is shared). OpenTelemetry's require hook is one
 * per process and hands a module over once: when it saw `pg` before this instrumentation registered (a second start in
 * the process), the loaded copy is patched here the way the hook would have.
 */
export function loadPgModule(directory: string = process.cwd()): void {
  const require = createRequire(join(directory, "package.json"));
  const pg = require("pg") as PgModule;
  const instrumentation = (globalThis as GlobalWithPgInstrumentation)[PG_INSTRUMENTATION_KEY];
  if (instrumentation === undefined || !instrumentation.isEnabled() || pg.Client?.prototype?.query?.__wrapped === true) {
    return;
  }
  const { version } = require("pg/package.json") as { version: string };
  for (const definition of instrumentation.getModuleDefinitions()) {
    if (definition.name !== "pg" || definition.patch === undefined) continue;
    definition.moduleExports = pg;
    definition.moduleVersion = version;
    definition.patch(pg, version);
  }
}

function isModuleNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "MODULE_NOT_FOUND";
}
