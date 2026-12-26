// Test databases for module unit tests (docs/02-module-standard.md §10): a real Postgres (PGlite)
// with the real migrations of the given modules. Migrating costs seconds, so each module set is
// migrated once into a template, and every call starts from a copy of the template's data folder
// (FIRE_TRACKER `src/db/test-db.ts`). The template is kept per test file, and per run when the
// global setup gives the run a folder (testing/template-store.ts). `reuse` hands back a used
// database reset to the template instead of a new copy (testing/reuse.ts). An app with its own
// migrations passes the same `app` hooks (and baseline) as to `migrate`, so module tables can
// reference app tables and a module the app's history already creates is adopted in the template.
import { PGlite, type Extensions } from "@electric-sql/pglite";
import type { AnySoftureModule } from "@softure-ai/core";
import { createPgliteHandle, type PgliteClientDatabase } from "./client.js";
import { migrate, type AppMigrationHook, type AppMigrations } from "./migrations/migrator.js";
import { describeProblem } from "./migrations/problems.js";
import { prepareTemplateDir } from "./testing/global-setup.js";
import { acquirePooledDatabase, closePooledDatabases } from "./testing/reuse.js";
import { computeTemplateName, getTemplateDir, readStoredTemplate, storeTemplate, TEMPLATE_DIR_VARIABLE } from "./testing/template-store.js";
import { guardPoolInsideTransaction } from "./testing/transaction-guard.js";

export {
  DEFAULT_DATABASE_OPENERS,
  expectEntriesOpenDatabase,
  findEntriesReachingDatabase,
  type EntryGuardOptions,
  type EntryReach,
} from "./entry-guard.js";
export { countStatements, recordStatements, type StatementLog, type StatementLogTarget } from "./testing/statement-log.js";
export { QUERY_OVERLAP_WARNING, watchQueryOverlaps, type QueryOverlapWatch, type WatchableClientClass } from "./testing/query-overlaps.js";
export { TEMPLATE_DIR_VARIABLE } from "./testing/template-store.js";
export { PoolInsideTransactionError } from "./testing/transaction-guard.js";

export interface TestDatabase {
  readonly db: PgliteClientDatabase;
  readonly client: PGlite;
  readonly close: () => Promise<void>;
}

export interface CreateTestDatabaseOptions {
  /**
   * The app's own migrations, run around the module files as `migrate` runs them. The template is
   * cached per hook object: define the hooks once, at module level, not inline per call.
   */
  readonly app?: AppMigrations;
  /**
   * Names what the app hooks migrate, for the run-wide template folder of the global setup. Needed only for a hook
   * other than `drizzleAppMigrations` (whose files are read); without it such a template is kept per test file.
   * Change it when those migrations change, e.g. include a version.
   */
  readonly templateKey?: string;
  /**
   * `true`: a database a test closed is reset to the template and handed out again (a few milliseconds instead of a
   * new copy). Rows, sequences and session state are reset; a test that changes the schema gets a fresh copy next
   * time. Two open databases never share an instance.
   */
  readonly reuse?: boolean;
  /**
   * PGlite extensions the migrations need, loaded into the template and every copy, e.g.
   * `{ vector, pg_trgm, unaccent }` from `@electric-sql/pglite-pgvector` and `@electric-sql/pglite/contrib/*`. PGlite
   * makes an extension available only when it is loaded, so a migration's `CREATE EXTENSION` fails without it. The
   * template is kept per set of extension names.
   */
  readonly extensions?: Extensions;
}

const templates = new Map<string, Promise<Blob | File>>();
const hookIds = new WeakMap<AppMigrationHook, number>();
let nextHookId = 1;

/**
 * A fresh, migrated, in-memory database per call. List the module under test and the modules it
 * depends on. Throws when a migration (a module file or an app hook) fails: that is a bug in the
 * module package or the app's migrations. A query on `db` or `client` from inside one of the
 * database's open transactions rejects with `PoolInsideTransactionError` instead of hanging.
 */
export async function createTestDatabase(modules: readonly AnySoftureModule[] = [], options: CreateTestDatabaseOptions = {}): Promise<TestDatabase> {
  const app = options.app ?? {};
  const extensions = options.extensions ?? {};
  const key = `${computeTemplateKey(modules, app, options.templateKey)}#extensions:${listExtensionNames(extensions)}`;
  const openCopy = async (): Promise<TestDatabase> => {
    const client = new PGlite({ loadDataDir: await getTemplate(key, { modules, app, templateKey: options.templateKey, extensions }), extensions });
    guardPoolInsideTransaction(client);
    const handle = await createPgliteHandle(client);
    return { db: handle.db, client, close: handle.close };
  };
  return options.reuse === true ? acquirePooledDatabase(key, openCopy) : openCopy();
}

/** What `createTemplateSetup` builds a template from: the same options `createTestDatabase` takes for it. */
export type TemplateSetupOptions = Pick<CreateTestDatabaseOptions, "app" | "templateKey" | "extensions">;

/**
 * A Vitest `globalSetup` function that builds the template of a module set in the main process, before any worker
 * starts (issue #1756), so the first test files load it from the run's folder instead of migrating it in parallel
 * inside their hooks. Gives the run a folder as `@softure-ai/db/testing/global-setup` does (a folder already set is
 * kept, so several setups share one) and removes a folder it created at the end. Pass the modules and options the
 * tests pass to `createTestDatabase`. Rejects when the migrations fail, and when a custom app hook has no
 * `templateKey`: such a template cannot be named across processes.
 */
export function createTemplateSetup(modules: readonly AnySoftureModule[], options: TemplateSetupOptions = {}): () => Promise<() => Promise<void>> {
  return async () => {
    const teardown = await prepareTemplateDir();
    try {
      await storeTemplateForRun({ modules, app: options.app ?? {}, templateKey: options.templateKey, extensions: options.extensions ?? {} });
    } catch (error) {
      await teardown();
      throw error;
    }
    return teardown;
  };
}

async function storeTemplateForRun(input: TemplateInput): Promise<void> {
  const dir = getTemplateDir();
  if (dir === null) {
    throw new Error(`createTemplateSetup: no template folder is set (${TEMPLATE_DIR_VARIABLE})`);
  }
  const name = await computeTemplateName({ modules: input.modules, app: input.app, templateKey: input.templateKey, extensionNames: listExtensionNames(input.extensions) });
  if (name === null) {
    throw new Error("createTemplateSetup: an app migration hook other than drizzleAppMigrations needs a templateKey, so the workers can find its template");
  }
  if ((await readStoredTemplate(dir, name)) === null) {
    await storeTemplate(dir, name, await buildTemplate(input));
  }
}

/** Closes the idle databases `reuse` keeps, so a test file can free them in `afterAll`. */
export function closeReusedTestDatabases(): Promise<void> {
  return closePooledDatabases();
}

function computeTemplateKey(modules: readonly AnySoftureModule[], app: AppMigrations, templateKey: string | undefined): string {
  const moduleKey = modules.map((module) => `${module.id}@${module.migrations?.dir.href ?? "-"}`).join("|");
  const baselineKey = Object.entries(app.baseline ?? {}).sort(([left], [right]) => left.localeCompare(right)).map(([id, through]) => `${id}:${through}`).join(",");
  return `${moduleKey}#before:${identifyHook(app.before)}#after:${identifyHook(app.after)}#baseline:${baselineKey}#key:${templateKey ?? "-"}`;
}

/** The extension names, sorted: what a template depends on (the extension objects carry no version). */
function listExtensionNames(extensions: Extensions): string {
  return Object.keys(extensions).sort().join(",");
}

interface TemplateInput {
  readonly modules: readonly AnySoftureModule[];
  readonly app: AppMigrations;
  readonly templateKey: string | undefined;
  readonly extensions: Extensions;
}

function getTemplate(key: string, input: TemplateInput): Promise<Blob | File> {
  let template = templates.get(key);
  if (template === undefined) {
    template = loadOrBuildTemplate(input);
    templates.set(key, template);
    // A failed build is not cached: the next call reports the problem again.
    template.catch(() => templates.delete(key));
  }
  return template;
}

// Hooks are functions, so the key holds an id per hook object rather than its source text.
function identifyHook(hook: AppMigrationHook | undefined): string {
  if (hook === undefined) {
    return "-";
  }
  let id = hookIds.get(hook);
  if (id === undefined) {
    id = nextHookId++;
    hookIds.set(hook, id);
  }
  return String(id);
}

// From the run's folder when another file already built it; otherwise built here and stored for the others.
async function loadOrBuildTemplate(input: TemplateInput): Promise<Blob | File> {
  const { modules, app, templateKey, extensions } = input;
  const dir = getTemplateDir();
  const name = dir === null ? null : await computeTemplateName({ modules, app, templateKey, extensionNames: listExtensionNames(extensions) });
  if (dir === null || name === null) {
    return buildTemplate(input);
  }
  const stored = await readStoredTemplate(dir, name);
  if (stored !== null) {
    return stored;
  }
  const built = await buildTemplate(input);
  await storeTemplate(dir, name, built);
  return built;
}

async function buildTemplate({ modules, app, extensions }: TemplateInput): Promise<Blob | File> {
  const handle = await createPgliteHandle(new PGlite({ extensions }));
  try {
    const result = await migrate(handle, { modules, app });
    if (!result.ok) {
      throw new Error(`createTestDatabase: migrations failed:\n${result.problems.map(describeProblem).join("\n")}`);
    }
    return await handle.client.dumpDataDir("none");
  } finally {
    await handle.close();
  }
}
