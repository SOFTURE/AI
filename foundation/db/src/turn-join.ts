// Selects asked in the same turn, sent as one statement (issue #2093). `readBatch` needs each reader rewritten as a
// part; this joins the statements that existing readers (drizzle, `Promise.all`) already ask side by side. Each cell
// travels as the text its type's output function writes (`concat`), the text the wire would have carried, and is
// parsed by the caller's own type parsers, so a reader gets the rows its own statement gives.
import type { Pool, QueryResult } from "pg";
import type { Database, DatabaseHandle, PostgresDatabase } from "./client.js";

/** Reads in one joined statement at most. */
export const MAX_JOINED_READS = 40;
/** Bind values in one joined statement at most (the protocol allows 65,535). */
export const MAX_JOINED_VALUES = 20_000;
/** A text whose last answer had more rows goes alone: its rows would travel twice as large in one JSON value. */
export const MAX_JOINED_ROWS = 400;
/** `json_build_array` takes at most 100 arguments; wider rows nest. */
const CELLS_PER_ARRAY = 100;
/** Statement texts whose fields a pool remembers. */
const MAX_KNOWN_TEXTS = 1_000;
/** A text that failed joined this many times in a row, while succeeding alone, is no longer joined. */
const MAX_JOIN_FAILURES = 2;

export interface JoiningOptions {
  /**
   * Told when a joined statement failed; its reads then ran one by one, so each caller got its own rows or error.
   * Default: one `console.warn` per failure, naming the error but no value.
   */
  readonly onJoinFailure?: (error: unknown) => void;
}

type TypeParser = (value: string) => unknown;

interface TypeSource {
  readonly getTypeParser: (oid: number, format?: "text" | "binary") => TypeParser;
}

interface FieldShape {
  readonly name: string;
  readonly dataTypeID: number;
  readonly format?: string;
}

interface ReadConfig {
  readonly text: string;
  readonly values: readonly unknown[];
  readonly rowMode: "array" | undefined;
  readonly types: TypeSource | undefined;
}

interface KnownText {
  fields: readonly FieldShape[] | undefined;
  lastRowCount: number;
  joinFailures: number;
  isRefused: boolean;
}

interface PendingRead {
  readonly config: ReadConfig;
  readonly known: KnownText;
  /** The statement text with its `$n` shifted by `offset`, set when the read joins a statement. */
  readonly shift: (offset: number) => string;
  readonly resolve: (result: QueryResult) => void;
  readonly reject: (error: unknown) => void;
}

type PoolQuery = (...args: unknown[]) => unknown;

const knownTextsByPool = new WeakMap<object, Map<string, KnownText>>();

const scheduleTurn: (run: () => void) => void =
  typeof setImmediate === "function" ? (run) => setImmediate(run) : (run) => setTimeout(run, 0);

// Matches the start of a plain select; a `with` may hold a data-modifying statement and is never joined.
const SELECT_START = /^\s*select\b/i;
// A locking clause or `select … into` writes or locks: such a statement goes alone.
const WRITING_SELECT = /\bfor\s+(?:update|no\s+key\s+update|share|key\s+share)\b|\binto\b/i;

function isIdentifierChar(char: string | undefined): boolean {
  return char !== undefined && /[\w$]/.test(char);
}

/**
 * The positions of the `$n` parameters of `text`, or null when the text holds what a plain scan cannot place safely:
 * a comment, a `;`, a dollar quote or an escape string (`E'…'`). Quoted literals and identifiers are skipped.
 */
export function findParameterSpans(text: string): { start: number; end: number; index: number }[] | null {
  const spans: { start: number; end: number; index: number }[] = [];
  let position = 0;
  while (position < text.length) {
    const char = text[position];
    const next = text[position + 1];
    if (char === ";" || (char === "-" && next === "-") || (char === "/" && next === "*")) return null;
    if (char === "'") {
      const before = text[position - 1];
      if ((before === "E" || before === "e") && !isIdentifierChar(text[position - 2])) return null;
      position = skipQuoted(text, position, "'");
      if (position < 0) return null;
      continue;
    }
    if (char === '"') {
      position = skipQuoted(text, position, '"');
      if (position < 0) return null;
      continue;
    }
    if (char === "$" && !isIdentifierChar(text[position - 1])) {
      const digits = /^\d+/.exec(text.slice(position + 1))?.[0];
      if (digits === undefined) return null;
      spans.push({ start: position, end: position + 1 + digits.length, index: Number(digits) });
      position += 1 + digits.length;
      continue;
    }
    position += 1;
  }
  return spans;
}

/** The index just past the closing quote of the quoted run that starts at `start`, or -1 when it never closes. */
function skipQuoted(text: string, start: number, quote: string): number {
  let position = start + 1;
  while (position < text.length) {
    if (text[position] === quote) {
      if (text[position + 1] === quote) {
        position += 2;
        continue;
      }
      return position + 1;
    }
    position += 1;
  }
  return -1;
}

function buildShift(text: string, spans: readonly { start: number; end: number; index: number }[]): (offset: number) => string {
  return (offset) => {
    if (offset === 0 || spans.length === 0) return text;
    let shifted = "";
    let last = 0;
    for (const span of spans) {
      shifted += `${text.slice(last, span.start)}$${span.index + offset}`;
      last = span.end;
    }
    return shifted + text.slice(last);
  };
}

function getKnownTexts(pool: object): Map<string, KnownText> {
  let known = knownTextsByPool.get(pool);
  if (known === undefined) {
    known = new Map();
    knownTextsByPool.set(pool, known);
  }
  return known;
}

/** The entry for `text`, moved to the newest end so the bound drops the texts least recently asked. */
function touchKnownText(pool: object, text: string): KnownText {
  const known = getKnownTexts(pool);
  let entry = known.get(text);
  if (entry === undefined) {
    entry = { fields: undefined, lastRowCount: 0, joinFailures: 0, isRefused: false };
  } else {
    known.delete(text);
  }
  known.set(text, entry);
  if (known.size > MAX_KNOWN_TEXTS) {
    const oldest = known.keys().next().value;
    if (oldest !== undefined) known.delete(oldest);
  }
  return entry;
}

function isPromiseForm(args: readonly unknown[]): boolean {
  return !args.some((arg) => typeof arg === "function");
}

/** The read a promise-form call asks for, or undefined when the call is not one this joins at all. */
function readConfigOf(args: readonly unknown[]): ReadConfig | undefined {
  const [first, second] = args;
  const values = Array.isArray(second) ? (second as unknown[]) : undefined;
  if (typeof first === "string") return { text: first, values: values ?? [], rowMode: undefined, types: undefined };
  if (typeof first !== "object" || first === null) return undefined;
  const config = first as Record<string, unknown>;
  // A submittable (a cursor, a stream) runs its own protocol.
  if (typeof config.submit === "function" || typeof config.text !== "string") return undefined;
  if (config.rowMode !== undefined && config.rowMode !== "array") return undefined;
  if (config.name !== undefined && config.name !== null && config.name !== "") return undefined;
  if (config.binary === true) return undefined;
  const ownValues = Array.isArray(config.values) ? (config.values as unknown[]) : [];
  return {
    text: config.text,
    values: values ?? ownValues,
    rowMode: config.rowMode === "array" ? "array" : undefined,
    types: config.types as TypeSource | undefined,
  };
}

function isJoinable(known: KnownText): boolean {
  const fields = known.fields;
  return (
    !known.isRefused &&
    fields !== undefined &&
    fields.length > 0 &&
    known.lastRowCount <= MAX_JOINED_ROWS &&
    fields.every((field) => field.format === undefined || field.format === "text")
  );
}

function quoteIdentifier(name: string): string {
  return `"${name}"`;
}

function buildCells(fieldCount: number): string {
  const cells = Array.from({ length: fieldCount }, (_unused, index) => {
    const column = `t.${quoteIdentifier(`c${index}`)}`;
    return `case when ${column} is null then null else concat(${column}) end`;
  });
  if (cells.length <= CELLS_PER_ARRAY) return `json_build_array(${cells.join(", ")})`;
  const chunks: string[] = [];
  for (let start = 0; start < cells.length; start += CELLS_PER_ARRAY) {
    chunks.push(`json_build_array(${cells.slice(start, start + CELLS_PER_ARRAY).join(", ")})`);
  }
  return `json_build_array(${chunks.join(", ")})`;
}

/** The joined statement for reads whose `$n` are already shifted to follow each other. Holds no literal. */
export function buildJoinedStatement(reads: readonly { readonly text: string; readonly fieldCount: number }[]): string {
  const columns = reads.map((read, readIndex) => {
    const aliases = Array.from({ length: read.fieldCount }, (_unused, index) => quoteIdentifier(`c${index}`)).join(", ");
    return `(select coalesce(json_agg(${buildCells(read.fieldCount)}), json_build_array()) from (${read.text}) as t(${aliases})) as ${quoteIdentifier(`p${readIndex}`)}`;
  });
  return `select ${columns.join(", ")}`;
}

function flattenCells(row: unknown, fieldCount: number): unknown[] {
  if (!Array.isArray(row)) throw new Error("joined read: a row did not come back as a JSON array");
  if (fieldCount <= CELLS_PER_ARRAY) return row;
  return (row as unknown[][]).flat();
}

async function loadDefaultTypes(): Promise<TypeSource> {
  const { default: pg } = await import("pg");
  return pg.types;
}

function decodeRead(read: PendingRead, raw: unknown, defaultTypes: TypeSource): QueryResult {
  const fields = read.known.fields ?? [];
  const rows: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!Array.isArray(rows)) throw new Error("joined read: a read did not come back as a JSON array");
  const types = read.config.types ?? defaultTypes;
  const parsers = fields.map((field) => types.getTypeParser(field.dataTypeID, "text"));
  const decoded = rows.map((row) => {
    const cells = flattenCells(row, fields.length);
    const values = cells.map((cell, index) => {
      if (cell === null) return null;
      if (typeof cell !== "string") throw new Error("joined read: a cell did not come back as text");
      return parsers[index]!(cell);
    });
    if (read.config.rowMode === "array") return values;
    const record: Record<string, unknown> = {};
    // Same as node-postgres: a later column of the same name wins.
    fields.forEach((field, index) => {
      record[field.name] = values[index];
    });
    return record;
  });
  return {
    command: "SELECT",
    rowCount: decoded.length,
    oid: 0,
    fields: fields as QueryResult["fields"],
    rows: decoded as QueryResult["rows"],
  };
}

function aloneConfigOf(read: PendingRead): Record<string, unknown> {
  const { text, values, rowMode, types } = read.config;
  return { text, values, rowMode, types };
}

function reportJoinFailure(error: unknown): void {
  const reason = error instanceof Error ? error.message : String(error);
  console.warn(`@softure-ai/db: a joined read failed (${reason}); its reads ran one by one.`);
}

/**
 * A node-postgres pool whose promise-form `query` sends the selects asked in the same turn of the event loop as one
 * statement. Everything else is the pool's own: `connect` (so transactions and dedicated clients), events, `end`.
 * Meant for one request: the app makes one per request (or per render) over its shared pool; what a statement's
 * columns are is kept per pool, by statement text.
 */
export function createJoiningPool(pool: Pool, options: JoiningOptions = {}): Pool {
  // Looked up on every call, so a wrapper installed on the pool later (a statement counter) still sees each statement.
  const poolQuery: PoolQuery = (...args) => (pool.query as unknown as PoolQuery).apply(pool, args);
  const onJoinFailure = options.onJoinFailure ?? reportJoinFailure;
  let pending: PendingRead[] = [];
  let defaultTypes: Promise<TypeSource> | undefined;

  async function runAlone(text: string, args: readonly unknown[]): Promise<QueryResult> {
    const result = (await poolQuery(...args)) as QueryResult;
    const known = touchKnownText(pool, text);
    if (Array.isArray(result.fields)) known.fields = result.fields;
    known.lastRowCount = Array.isArray(result.rows) ? result.rows.length : 0;
    return result;
  }

  function settleAlone(read: PendingRead): Promise<boolean> {
    return runAlone(read.config.text, [aloneConfigOf(read)]).then(
      (result) => {
        read.resolve(result);
        return true;
      },
      (error: unknown) => {
        read.reject(error);
        return false;
      },
    );
  }

  async function runJoined(reads: PendingRead[]): Promise<void> {
    let offset = 0;
    const text = buildJoinedStatement(
      reads.map((read) => {
        const shifted = read.shift(offset);
        offset += read.config.values.length;
        return { text: shifted, fieldCount: read.known.fields?.length ?? 0 };
      }),
    );
    const values = reads.flatMap((read) => read.config.values);
    try {
      defaultTypes ??= loadDefaultTypes();
      const types = await defaultTypes;
      // The envelope comes back as raw text whatever parsers the pool was given; cells use each caller's parsers.
      const result = (await poolQuery({ text, values, types: { getTypeParser: () => (value: string) => value } })) as QueryResult;
      const row = (result.rows[0] ?? {}) as Record<string, unknown>;
      const decoded = reads.map((read, index) => decodeRead(read, row[`p${index}`], types));
      reads.forEach((read, index) => {
        const result = decoded[index]!;
        read.known.lastRowCount = result.rows.length;
        read.known.joinFailures = 0;
        read.resolve(result);
      });
    } catch (error) {
      onJoinFailure(error);
      const outcomes = await Promise.allSettled(reads.map((read) => runAlone(read.config.text, [aloneConfigOf(read)])));
      // One failed join counts once per text, and only for a text that succeeded alone. Counted before any caller
      // resumes, so a caller's next read already sees it.
      const failedTexts = new Set(reads.filter((_read, index) => outcomes[index]!.status === "fulfilled").map((read) => read.known));
      for (const known of failedTexts) {
        known.joinFailures += 1;
        if (known.joinFailures >= MAX_JOIN_FAILURES) known.isRefused = true;
      }
      outcomes.forEach((outcome, index) => {
        const read = reads[index]!;
        if (outcome.status === "fulfilled") read.resolve(outcome.value);
        else read.reject(outcome.reason);
      });
    }
  }

  function flush(): void {
    const reads = pending;
    pending = [];
    if (reads.length === 1) {
      void settleAlone(reads[0]!);
      return;
    }
    let group: PendingRead[] = [];
    let groupValues = 0;
    const send = () => {
      if (group.length === 1) void settleAlone(group[0]!);
      else if (group.length > 1) void runJoined(group);
      group = [];
      groupValues = 0;
    };
    for (const read of reads) {
      const valueCount = read.config.values.length;
      if (group.length >= MAX_JOINED_READS || (group.length > 0 && groupValues + valueCount > MAX_JOINED_VALUES)) send();
      group.push(read);
      groupValues += valueCount;
    }
    send();
  }

  function query(...args: unknown[]): unknown {
    if (!isPromiseForm(args)) return poolQuery(...args);
    const config = readConfigOf(args);
    if (config === undefined || !SELECT_START.test(config.text) || WRITING_SELECT.test(config.text)) {
      return poolQuery(...args);
    }
    const spans = config.values.length > MAX_JOINED_VALUES ? null : findParameterSpans(config.text);
    const known = touchKnownText(pool, config.text);
    if (spans === null || !isJoinable(known)) return runAlone(config.text, args);
    return new Promise<QueryResult>((resolve, reject) => {
      pending.push({ config, known, shift: buildShift(config.text, spans), resolve, reject });
      if (pending.length === 1) scheduleTurn(flush);
    });
  }

  return new Proxy(pool, {
    get(target, property) {
      if (property === "query") return query;
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
}

/**
 * The handle's drizzle database with its selects joined per turn (`createJoiningPool`), for one request or one render.
 * A PGlite handle's own database comes back unchanged: one in-process connection has no round trip to save.
 */
export async function createJoinedDatabase(handle: DatabaseHandle, options: JoiningOptions = {}): Promise<Database> {
  if (handle.kind === "pglite") return handle.db;
  return createJoinedPostgresDatabase(handle.pool, options);
}

/** A drizzle database over `createJoiningPool(pool)`. */
export async function createJoinedPostgresDatabase(pool: Pool, options: JoiningOptions = {}): Promise<PostgresDatabase> {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return drizzle({ client: createJoiningPool(pool, options) });
}
