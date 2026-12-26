import { formatCollections, type CollectionsReport } from "./collections.js";
import { findViolations, type Budget, type Measurement } from "./budgets.js";
import type { UndoDifference, UndoJournal } from "./journal.js";
import { formatMemoryLimit, isOverLimit, type MemoryLimitReport } from "./memory-limit.js";
import { assertLocalPostgres } from "./local-database.js";
import { BENCH_USAGE, parseBenchArgs, type BenchOptions } from "./options.js";
import { formatJsonReport, formatReport, type BenchResult } from "./report.js";
import { BenchFailure, type BenchClient, type BenchContext, type BenchSection } from "./sections.js";
import { measureCpuReferenceMs } from "./stats.js";

/** Exit codes of a run: budgets hold, a budget exceeded, the run could not measure. */
export const BENCH_EXIT = { ok: 0, exceeded: 1, failed: 2 } as const;
export type BenchExitCode = (typeof BENCH_EXIT)[keyof typeof BENCH_EXIT];

/** A running benchmarked server. */
export interface BenchServerHandle extends BenchClient {
  stop(): Promise<void>;
  /** The server's peak resident memory in MB, read before it stops and printed in the report. */
  readPeakMemoryMb?(): number | undefined;
  /** The server's memory limit and how it kept it (`startBenchServer({ memoryLimitMb })`), printed in the report. */
  readMemoryLimit?(): Promise<MemoryLimitReport | undefined>;
  /** The server's garbage collections (`startBenchServer({ collections })`), printed beside the memory lines. */
  readCollections?(): Promise<CollectionsReport | undefined>;
}

/** Row counts by table, to tell whether the run left the data as it found it. */
export type RowCounts = Readonly<Record<string, number>>;

export interface BenchConfig<TSection extends string = string> {
  readonly budgets: readonly Budget<TSection>[];
  readonly sections: readonly BenchSection<TSection>[];
  /** Builds the app; runs with `--build`. The benchmark measures the build, not the working tree. */
  readonly build?: () => Promise<void>;
  /** Starts the production build on `port` (e.g. `startBenchServer`); called when a section needs a server. */
  readonly startServer?: (port: number) => Promise<BenchServerHandle>;
  /** This process's cumulative statement count, e.g. `installStatementCounter()` of `@softure-ai/testing/pg`. */
  readonly readStatements?: () => number;
  /** Row counts of the tables the run touches, taken before the run and after `restore`. */
  readonly snapshot?: () => Promise<RowCounts>;
  /** Puts the account back as the seed left it; runs at the end, also after a failure or a signal. */
  readonly restore?: () => Promise<void> | void;
  /**
   * The undo journal (`openUndoJournal`): write and job sections undo each sample with it and count the rows written.
   * The run finishes it at the end (after `restore`), also after a failure or a signal, and exits 2 naming every
   * table whose content differs from the start.
   */
  readonly journal?: UndoJournal;
  /** Checks `DATABASE_URL` and `NODE_ENV` before anything runs (`assertLocalPostgres`). Default: true. */
  readonly checkDatabase?: boolean;
  /** Where the report goes. Default: stdout. */
  readonly write?: (text: string) => void;
  /** Where errors go. Default: stderr. */
  readonly writeError?: (text: string) => void;
  /** The clock, in ms. Default: `performance.now`. */
  readonly now?: () => number;
  /** The CPU reference. Default: `measureCpuReferenceMs()`. */
  readonly measureCpuReference?: () => number;
}

/**
 * Runs a benchmark from the command line: `process.exitCode = await runBench(config, process.argv.slice(2))`.
 * Returns 0 when the budgets hold (or `--report-only`), 1 when one is exceeded, 2 when the run could not measure: a
 * usage error, a refused database, a failed section, or row counts that differ after `restore`.
 */
export async function runBench<TSection extends string>(config: BenchConfig<TSection>, argv: readonly string[]): Promise<BenchExitCode> {
  const write = config.write ?? ((text: string) => void process.stdout.write(`${text}\n`));
  const writeError = config.writeError ?? ((text: string) => void process.stderr.write(`${text}\n`));
  const args = parseBenchArgs(argv);
  if (!args.ok) {
    writeError(args.error);
    return BENCH_EXIT.failed;
  }
  const { options } = args;
  let server: BenchServerHandle | undefined;
  let limited: BenchServerHandle | undefined;
  let restored = false;
  let differences: readonly UndoDifference[] | undefined;
  const cleanUp = async (): Promise<void> => {
    const stopping = server?.stop();
    server = undefined;
    try {
      if (!restored) {
        restored = true;
        await config.restore?.();
      }
    } finally {
      try {
        if (config.journal !== undefined && differences === undefined) differences = await config.journal.finish();
      } finally {
        await stopping;
      }
    }
  };
  const onSignal = (signal: NodeJS.Signals): void => {
    removeSignalHandlers();
    void cleanUp().finally(() => process.kill(process.pid, signal));
  };
  const removeSignalHandlers = (): void => {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
  };
  try {
    if (config.checkDatabase !== false) assertLocalPostgres();
    if (options.build) {
      if (config.build === undefined) throw new BenchFailure("--build was passed and the benchmark has no build step.");
      await config.build();
    }
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
    const before = await config.snapshot?.();
    const sections = config.sections.filter((section) => isSectionSelected(section, options));
    if (sections.some((section) => section.needsServer)) {
      if (config.startServer === undefined) throw new BenchFailure("A section needs the benchmarked server and the benchmark has no startServer.");
      server = await config.startServer(options.port);
      limited = server;
    }
    const context = createContext(config, options, server);
    const measurements: Measurement<TSection>[] = [];
    for (const section of sections) measurements.push(...(await section.run(context)));
    const peakMemoryMb = server?.readPeakMemoryMb?.();
    await cleanUp();
    const memoryLimit = await limited?.readMemoryLimit?.();
    const collections = await limited?.readCollections?.();
    if (differences !== undefined && differences.length > 0) {
      throw new BenchFailure(`the data was not restored: ${differences.map(({ table, reason }) => `${table} (${reason})`).join(", ")} differ from the start.`);
    }
    if (before !== undefined && config.snapshot !== undefined) assertSameRowCounts(before, await config.snapshot());
    if (options.only.length > 0 && measurements.length === 0) throw new BenchFailure(`--only ${options.only.join(",")} matched no scenario.`);
    const result: BenchResult<TSection> = {
      cpuReferenceMs: (config.measureCpuReference ?? (() => measureCpuReferenceMs()))(),
      ...(peakMemoryMb === undefined ? {} : { peakMemoryMb }),
      ...(memoryLimit === undefined ? {} : { memoryLimit }),
      ...(collections === undefined ? {} : { collections }),
      measurements,
      violations: findViolations(measurements, config.budgets),
    };
    write(options.json ? formatJsonReport(result) : formatReport(result));
    const exceeded = result.violations.length > 0 || (memoryLimit !== undefined && isOverLimit(memoryLimit));
    return exceeded && !options.reportOnly ? BENCH_EXIT.exceeded : BENCH_EXIT.ok;
  } catch (error) {
    writeError(`Benchmark could not measure: ${error instanceof Error ? error.message : String(error)}`);
    try {
      await cleanUp();
      const memoryLimit = await limited?.readMemoryLimit?.();
      // A server the kernel killed for memory fails its requests: say why, beside the failure.
      if (memoryLimit !== undefined && isOverLimit(memoryLimit)) {
        writeError(formatMemoryLimit(memoryLimit));
        const collections = await limited?.readCollections?.();
        if (collections !== undefined) writeError(formatCollections(collections));
      }
    } catch {
      // The clean-up failure is reported by the finally block below.
    }
    if (!(error instanceof BenchFailure) && error instanceof Error && error.stack !== undefined) writeError(error.stack);
    return BENCH_EXIT.failed;
  } finally {
    removeSignalHandlers();
    try {
      await cleanUp();
    } catch (error) {
      writeError(`Benchmark could not restore the account: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

export { BENCH_USAGE };

function createContext(config: BenchConfig<string>, options: BenchOptions, client: BenchClient | undefined): BenchContext {
  return {
    options,
    client,
    readStatements: config.readStatements,
    journal: config.journal,
    now: config.now ?? (() => performance.now()),
    includes: (section, name) => options.only.length === 0 || options.only.includes(section) || options.only.includes(name),
  };
}

function isSectionSelected(section: BenchSection<string>, options: BenchOptions): boolean {
  return options.only.length === 0 || section.labels.some((label) => options.only.includes(label));
}

function assertSameRowCounts(before: RowCounts, after: RowCounts): void {
  const tables = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const changed = tables.filter((table) => before[table] !== after[table]);
  if (changed.length > 0) {
    const detail = changed.map((table) => `${table} ${String(before[table] ?? "none")} -> ${String(after[table] ?? "none")}`).join(", ");
    throw new BenchFailure(`the account was not restored: row counts differ (${detail}).`);
  }
}
