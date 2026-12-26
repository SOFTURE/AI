// An undo journal for a local Postgres (issue #2084): row triggers copy every changed row into a journal table, and
// `undo()` replays it backwards, so a write that inserts, deletes or cascades can be measured again from the same data.
// The journal lives in its own schema, so a killed run leaves it behind and the next `openUndoJournal` undoes it before
// anything writes.
import { cp, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { BenchFailure } from "./sections.js";

/** The schema that holds the journal, its trigger function and the sequence values taken at the start. */
export const UNDO_JOURNAL_SCHEMA = "softure_bench_undo";

/** Any client that runs one parameterized statement: a `pg` pool or client, PGlite. */
export interface QueryClient {
  query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

export interface UndoJournalOptions {
  /** The schemas whose tables are journaled. Default: `["public"]`. */
  readonly schemas?: readonly string[];
  /** Tables left out, as `table` (in any journaled schema) or `schema.table`: a log the run may grow. */
  readonly exclude?: readonly string[];
  /** Folders restored from a copy on every `undo()`: uploaded files, caches. A missing folder is removed again. */
  readonly folders?: readonly string[];
}

export interface SettleOptions {
  /** How long the journal must stay unchanged, in ms. Default: 50. */
  readonly quietMs?: number;
  /** How long to wait at most, in ms. Default: 5000. */
  readonly timeoutMs?: number;
}

/** A table whose content differs from the start, after the final undo. */
export interface UndoDifference {
  /** `schema.table`. */
  readonly table: string;
  readonly reason: "content" | "missing" | "new";
}

export interface UndoJournal {
  /** Runs SQL on the journal's client, journaled like any write (a scenario's `prepare`). */
  execute(sql: string): Promise<void>;
  /**
   * Rows written (inserted, updated or deleted, one per row change) since the last `undo()`, leaving out the tables of
   * `except` (`schema.table` or `table`).
   */
  countWrittenRows(except?: readonly string[]): Promise<number>;
  /** Waits until no row has been written for `quietMs` (a server that writes after its answer); returns the count. */
  settle(options?: SettleOptions): Promise<number>;
  /** Puts every journaled row, sequence and folder back as it was at the start; returns the rows undone. */
  undo(): Promise<number>;
  /**
   * Undoes, removes the journal and its triggers, and compares each table's content with the start. Returns the
   * tables that differ (empty when the data is as it was); a second call returns the same answer.
   */
  finish(): Promise<readonly UndoDifference[]>;
}

const SCHEMA = UNDO_JOURNAL_SCHEMA;

/**
 * Opens the journal on a local benchmark database. A journal a killed run left is undone and removed first; then each
 * table's content hash and each sequence's value are taken, and every table of `schemas` gets a row trigger. `undo`
 * replays under `session_replication_role = replica` (no trigger fires, no foreign key is checked), so the role must
 * be a superuser or have that setting granted.
 */
export async function openUndoJournal(client: QueryClient, options: UndoJournalOptions = {}): Promise<UndoJournal> {
  const schemas = [...(options.schemas ?? ["public"])];
  if (schemas.includes(SCHEMA)) throw new BenchFailure(`The undo journal cannot journal its own schema ${SCHEMA}.`);
  await recoverLeftJournal(client);
  const tables = (await listTables(client, schemas)).filter((table) => !isExcluded(table, options.exclude ?? []));
  const hashes = await readContentHashes(client, tables);
  const folders = await copyFolders(options.folders ?? []);
  await installJournal(client, schemas, tables);
  let finished: readonly UndoDifference[] | undefined;
  const countWrittenRows = async (except: readonly string[] = []): Promise<number> =>
    readCount(
      client,
      `SELECT count(*)::int AS value FROM ${SCHEMA}.journal
        WHERE NOT (table_schema || '.' || table_name = ANY($1::text[]) OR table_name = ANY($1::text[]))`,
      [except],
    );
  const undo = async (): Promise<number> => {
    const undone = await runUndo(client);
    for (const folder of folders) await restoreFolder(folder);
    return undone;
  };
  return {
    async execute(sql) {
      await client.query(sql);
    },
    countWrittenRows,
    async settle(settleOptions = {}) {
      const quietMs = settleOptions.quietMs ?? 50;
      const deadline = Date.now() + (settleOptions.timeoutMs ?? 5000);
      let last = await readCount(client, `SELECT coalesce(max(id), 0)::int AS value FROM ${SCHEMA}.journal`);
      for (;;) {
        await sleep(quietMs);
        const next = await readCount(client, `SELECT coalesce(max(id), 0)::int AS value FROM ${SCHEMA}.journal`);
        if (next === last) return countWrittenRows();
        if (Date.now() >= deadline) throw new BenchFailure(`The undo journal was still growing after ${String(settleOptions.timeoutMs ?? 5000)} ms.`);
        last = next;
      }
    },
    undo,
    async finish() {
      if (finished !== undefined) return finished;
      await undo();
      await client.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
      for (const folder of folders) if (folder.copy !== undefined) await rm(folder.copy.root, { recursive: true, force: true });
      const after = await readContentHashes(client, await listTables(client, schemas));
      finished = compareHashes(hashes, new Map([...after].filter(([table]) => !isExcluded(table, options.exclude ?? []))));
      return finished;
    },
  };
}

/** Undoes and removes a journal a killed run left behind; returns the rows it undid (0 when there was none). */
export async function recoverLeftJournal(client: QueryClient): Promise<number> {
  const found = await client.query("SELECT 1 FROM pg_namespace WHERE nspname = $1", [SCHEMA]);
  if (found.rows.length === 0) return 0;
  const undone = await runUndo(client);
  await client.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
  return undone;
}

async function runUndo(client: QueryClient): Promise<number> {
  try {
    return await readCount(client, `SELECT ${SCHEMA}.undo()::int AS value`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new BenchFailure(
      `The undo journal could not put the data back: ${message} (it sets session_replication_role, which needs a superuser or a granted setting).`,
      { cause: error },
    );
  }
}

async function listTables(client: QueryClient, schemas: readonly string[]): Promise<string[]> {
  const result = await client.query(
    `SELECT format('%I.%I', n.nspname, c.relname) AS name
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ANY($1::text[]) AND c.relkind IN ('r', 'p') AND NOT c.relispartition AND c.relpersistence <> 't'
      ORDER BY 1`,
    [schemas],
  );
  return result.rows.map((row) => String((row as { name: unknown }).name));
}

function isExcluded(table: string, exclude: readonly string[]): boolean {
  const bare = table.slice(table.indexOf(".") + 1).replaceAll('"', "");
  return exclude.some((name) => name === table || name === table.replaceAll('"', "") || name === bare);
}

async function readContentHashes(client: QueryClient, tables: readonly string[]): Promise<Map<string, string>> {
  const hashes = new Map<string, string>();
  for (const table of tables) {
    // Order-independent: the hash of the sorted row hashes, so an undo that puts a row back at another place matches.
    const hash = await client.query(
      `SELECT md5(coalesce(string_agg(row_hash, '' ORDER BY row_hash), '')) AS value
         FROM (SELECT md5(to_jsonb(t)::text) AS row_hash FROM ${table} t) rows`,
    );
    const value = (hash.rows[0] as { value?: unknown } | undefined)?.value;
    hashes.set(table, typeof value === "string" ? value : "");
  }
  return hashes;
}

function compareHashes(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): UndoDifference[] {
  const differences: UndoDifference[] = [];
  for (const [table, hash] of before) {
    const now = after.get(table);
    if (now === undefined) differences.push({ table, reason: "missing" });
    else if (now !== hash) differences.push({ table, reason: "content" });
  }
  for (const table of after.keys()) if (!before.has(table)) differences.push({ table, reason: "new" });
  return differences.sort((left, right) => left.table.localeCompare(right.table));
}

async function installJournal(client: QueryClient, schemas: readonly string[], tables: readonly string[]): Promise<void> {
  await client.query(`CREATE SCHEMA ${SCHEMA}`);
  await client.query(
    `CREATE TABLE ${SCHEMA}.journal (
       id bigserial PRIMARY KEY, table_schema text NOT NULL, table_name text NOT NULL, op text NOT NULL,
       old_row jsonb, new_row jsonb)`,
  );
  await client.query(`CREATE TABLE ${SCHEMA}.sequences (name text PRIMARY KEY, last_value bigint, start_value bigint NOT NULL)`);
  await client.query(
    `INSERT INTO ${SCHEMA}.sequences (name, last_value, start_value)
     SELECT format('%I.%I', schemaname, sequencename), last_value, start_value FROM pg_sequences WHERE schemaname = ANY($1::text[])`,
    [schemas],
  );
  await client.query(RECORD_FUNCTION);
  await client.query(UNDO_FUNCTION);
  for (const table of tables) {
    await client.query(`CREATE TRIGGER softure_bench_undo AFTER INSERT OR UPDATE OR DELETE ON ${table} FOR EACH ROW EXECUTE FUNCTION ${SCHEMA}.record()`);
  }
}

const RECORD_FUNCTION = `
CREATE FUNCTION ${SCHEMA}.record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO ${SCHEMA}.journal (table_schema, table_name, op, old_row, new_row)
  VALUES (TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP,
          CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
          CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END);
  RETURN NULL;
END $$`;

// Newest first: a deleted row is inserted again, an inserted row deleted (by primary key, or by its whole content when
// the table has none), an updated row gets its changed columns back. Generated columns are never written.
const UNDO_FUNCTION = `
CREATE FUNCTION ${SCHEMA}.undo() RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  entry record;
  target text;
  key_columns text[];
  value_columns text[];
  changed text[];
  locate text;
  undone bigint := 0;
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  FOR entry IN SELECT * FROM ${SCHEMA}.journal ORDER BY id DESC LOOP
    target := format('%I.%I', entry.table_schema, entry.table_name);
    SELECT array_agg(a.attname::text ORDER BY a.attnum) INTO key_columns
      FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
     WHERE i.indrelid = target::regclass AND i.indisprimary;
    SELECT array_agg(attname::text ORDER BY attnum) INTO value_columns
      FROM pg_attribute WHERE attrelid = target::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = '';
    IF key_columns IS NULL THEN
      locate := format('ctid = (SELECT x.ctid FROM %s x WHERE to_jsonb(x) = $2 LIMIT 1)', target);
    ELSE
      locate := format('(%s) = (SELECT %s FROM jsonb_populate_record(NULL::%s, $2))',
        (SELECT string_agg(format('t.%I', c), ', ') FROM unnest(key_columns) c),
        (SELECT string_agg(format('%I', c), ', ') FROM unnest(key_columns) c), target);
    END IF;
    IF entry.op = 'INSERT' THEN
      EXECUTE format('DELETE FROM %s t WHERE %s', target, locate) USING NULL::jsonb, entry.new_row;
    ELSIF entry.op = 'DELETE' THEN
      EXECUTE format('INSERT INTO %s (%s) OVERRIDING SYSTEM VALUE SELECT %s FROM jsonb_populate_record(NULL::%s, $1)', target,
        (SELECT string_agg(format('%I', c), ', ') FROM unnest(value_columns) c),
        (SELECT string_agg(format('%I', c), ', ') FROM unnest(value_columns) c), target) USING entry.old_row;
    ELSE
      SELECT array_agg(c) INTO changed FROM unnest(value_columns) c WHERE entry.old_row -> c IS DISTINCT FROM entry.new_row -> c;
      IF changed IS NOT NULL THEN
        EXECUTE format('UPDATE %s t SET (%s) = (SELECT %s FROM jsonb_populate_record(NULL::%s, $1)) WHERE %s', target,
          (SELECT string_agg(format('%I', c), ', ') FROM unnest(changed) c),
          (SELECT string_agg(format('%I', c), ', ') FROM unnest(changed) c), target, locate) USING entry.old_row, entry.new_row;
      END IF;
    END IF;
    undone := undone + 1;
  END LOOP;
  DELETE FROM ${SCHEMA}.journal;
  PERFORM setval(name, coalesce(last_value, start_value), last_value IS NOT NULL) FROM ${SCHEMA}.sequences;
  RETURN undone;
END $$`;

interface FolderCopy {
  readonly path: string;
  /** `undefined` when the folder did not exist at the start. */
  readonly copy: { readonly root: string; readonly folder: string } | undefined;
}

async function copyFolders(folders: readonly string[]): Promise<FolderCopy[]> {
  const copies: FolderCopy[] = [];
  for (const folder of folders) {
    const path = resolve(folder);
    if (!(await isDirectory(path))) {
      copies.push({ path, copy: undefined });
      continue;
    }
    const root = await mkdtemp(join(tmpdir(), "softure-bench-folder-"));
    const copy = join(root, "copy");
    await cp(path, copy, { recursive: true, preserveTimestamps: true });
    copies.push({ path, copy: { root, folder: copy } });
  }
  return copies;
}

async function restoreFolder(folder: FolderCopy): Promise<void> {
  await rm(folder.path, { recursive: true, force: true });
  if (folder.copy !== undefined) await cp(folder.copy.folder, folder.path, { recursive: true, preserveTimestamps: true });
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    // A folder that does not exist yet: the undo removes whatever the run creates there.
    return false;
  }
}

async function readCount(client: QueryClient, sql: string, params?: unknown[]): Promise<number> {
  const result = await client.query(sql, params);
  return Number((result.rows[0] as { value: unknown } | undefined)?.value ?? 0);
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}
