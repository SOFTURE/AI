// Worker jobs as a benchmark section (issue #2084). A job handler is not reachable over HTTP: the section queues the
// job with the app's own call, runs it in this process with the app's `runDueJobs` (of `@softure-ai/jobs`, passed as a
// function so this package does not depend on it), and reports time, statements and rows written.
import type { Measurement } from "./budgets.js";
import { BenchFailure, prepareStep, readAnswer, runCheck, summarizeSamples, throwFailures, type BenchSection, type PrepareStep } from "./sections.js";

/** What `runDueJobs` of `@softure-ai/jobs` answers. */
export interface JobRunReport {
  readonly succeeded: number;
  readonly retried: number;
  readonly failed: number;
  readonly cancelled?: number;
  readonly stale?: number;
}

/** The logger `runDueJobs` takes (`JobsLogger` of `@softure-ai/jobs`): the section keeps what it reports. */
export interface BenchJobLogger {
  info(message: string, fields?: Readonly<Record<string, unknown>>): void;
  warn(message: string, fields?: Readonly<Record<string, unknown>>): void;
  error(message: string, fields?: Readonly<Record<string, unknown>>): void;
}

export interface JobScenario {
  readonly name: string;
  /** Runs before each sample, untimed: SQL (needs `BenchConfig.journal`) or a function. Undone with the job. */
  readonly prepare?: PrepareStep;
  /** Other calls before each sample, untimed, after `prepare`. Undone with the job. */
  readonly setup?: () => Promise<unknown>;
  /**
   * Queues the job: `enqueueJob(ctx, { queue, payload })`, or a call that queues it and may stay open until the job
   * is done (a request that waits for its result). Untimed.
   */
  readonly queue: () => Promise<unknown>;
  /** Reads what `queue` answered once the job ran (a `Response` as its body text): return a message, or throw, to refuse. */
  readonly check?: (answer: unknown) => string | undefined | void;
  /** With a journal, a job that wrote no row fails. `false` for a job that only reads or calls out. Default: true. */
  readonly writes?: boolean;
}

export interface JobSectionOptions<TSection extends string> {
  /** Default: `"job"`. */
  readonly section?: TSection;
  readonly jobs: readonly JobScenario[];
  /** Runs every due job once, in this process: `({ logger }) => runDueJobs(ctx, { handlers, logger })`. */
  readonly run: (options: { readonly logger: BenchJobLogger }) => Promise<JobRunReport>;
  /** Tables whose writes are not the job's work (`schema.table` or `table`). Default: `JOBS_BOOKKEEPING_TABLES`. */
  readonly bookkeepingTables?: readonly string[];
  /** How long a queued job may take to become due and how long `queue` may stay open after it ran, in ms. Default: 30 000. */
  readonly timeoutMs?: number;
}

const POLL_MS = 5;

/**
 * The tables of `@softure-ai/jobs` that record the queue itself (the job row, its run, leases, pacing): their rows are
 * the worker's bookkeeping, not the job's work, so `rows` leaves them out by default.
 */
export const JOBS_BOOKKEEPING_TABLES: readonly string[] = [
  "jobs.jobs",
  "jobs.runs",
  "jobs.queue_state",
  "jobs.rate_claims",
  "jobs.rate_gates",
  "jobs.worker_heartbeats",
  "jobs.schedules",
];

/**
 * Worker jobs: per run `prepare`, `setup`, `queue()`, then `run` until it ran a job (the timed part), then the answer of
 * `queue` checked. `ms` is the run that ran the job, `statements` this process's statements during it, `rows` the rows
 * the journal counted for it outside the queue's own tables. A job that failed, was retried or cancelled, or never became due fails the scenario with
 * the errors the run logged; every scenario runs and their failures are reported together.
 */
export function benchJobs<TSection extends string = "job">(options: JobSectionOptions<TSection>): BenchSection<TSection> {
  const section = options.section ?? ("job" as TSection);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const bookkeeping = options.bookkeepingTables ?? JOBS_BOOKKEEPING_TABLES;
  return {
    section,
    labels: [section, ...options.jobs.map((job) => job.name)],
    needsServer: false,
    async run(context) {
      const measurements: Measurement<TSection>[] = [];
      const failures: string[] = [];
      for (const job of options.jobs) {
        if (!context.includes(section, job.name)) continue;
        const label = `${section} ${job.name}`;
        try {
          const samples: number[] = [];
          let statements: number | undefined;
          let rows: number | undefined;
          for (let run = 0; run < context.options.runs; run += 1) {
            await prepareStep(context, section, job);
            try {
              const queued = track(job.queue());
              const logged: string[] = [];
              const logger = createLogger(logged);
              const deadline = context.now() + timeoutMs;
              for (;;) {
                const base = context.journal === undefined ? 0 : await context.journal.countWrittenRows(bookkeeping);
                const before = context.readStatements?.();
                const startedAt = context.now();
                const report = await options.run({ logger });
                const ms = context.now() - startedAt;
                if (countAttempts(report) > 0) {
                  assertSucceeded(label, report, logged);
                  samples.push(ms);
                  if (before !== undefined && context.readStatements !== undefined) statements = context.readStatements() - before;
                  if (context.journal !== undefined) {
                    rows = (await context.journal.countWrittenRows(bookkeeping)) - base;
                    if (rows === 0 && job.writes !== false) throw new BenchFailure(`${label}: the job wrote no row; pass writes: false for a job that only reads.`);
                  }
                  break;
                }
                if (queued.settled !== undefined) {
                  if (queued.settled.ok) throw new BenchFailure(`${label}: queue() finished and no job became due.`);
                  throw new BenchFailure(`${label}: queue() threw: ${describe(queued.settled.error)}`, { cause: queued.settled.error });
                }
                if (context.now() >= deadline) throw new BenchFailure(`${label}: no job became due within ${String(timeoutMs)} ms.`);
                await sleep(POLL_MS);
              }
              const answer = await waitForQueue(queued.promise, timeoutMs, label);
              if (job.check !== undefined && run === 0) runCheck(section, job.name, job.check, await readAnswer(answer));
            } finally {
              await context.journal?.undo();
            }
          }
          measurements.push({
            section,
            name: job.name,
            ms: summarizeSamples(section, job.name, samples),
            ...(statements === undefined ? {} : { statements }),
            ...(rows === undefined ? {} : { rows }),
          });
        } catch (error) {
          if (!(error instanceof BenchFailure)) throw error;
          failures.push(error.message);
        }
      }
      throwFailures(failures);
      return measurements;
    },
  };
}

interface Tracked {
  readonly promise: Promise<unknown>;
  settled: { readonly ok: true } | { readonly ok: false; readonly error: unknown } | undefined;
}

function track(promise: Promise<unknown>): Tracked {
  const tracked: Tracked = { promise, settled: undefined };
  promise.then(
    () => (tracked.settled = { ok: true }),
    (error: unknown) => (tracked.settled = { ok: false, error }),
  );
  return tracked;
}

function countAttempts(report: JobRunReport): number {
  return report.succeeded + report.retried + report.failed + (report.cancelled ?? 0);
}

function assertSucceeded(label: string, report: JobRunReport, logged: readonly string[]): void {
  const unsuccessful = report.failed + report.retried + (report.cancelled ?? 0);
  if (unsuccessful === 0) return;
  const counts = `${String(report.failed)} failed, ${String(report.retried)} retried, ${String(report.cancelled ?? 0)} cancelled`;
  const detail = logged.length === 0 ? "" : `: ${logged.join("; ")}`;
  throw new BenchFailure(`${label}: the job did not succeed (${counts})${detail}`);
}

/** Keeps every warning and error the run logs, with its error's message. */
function createLogger(logged: string[]): BenchJobLogger {
  const keep = (message: string, fields?: Readonly<Record<string, unknown>>): void => {
    const error = fields?.error;
    logged.push(error === undefined ? message : `${message}: ${describe(error)}`);
  };
  return { info: () => undefined, warn: keep, error: keep };
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function waitForQueue(promise: Promise<unknown>, ms: number, label: string): Promise<unknown> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BenchFailure(`${label}: queue() stayed open ${String(ms)} ms after the job ran.`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } catch (error) {
    if (error instanceof BenchFailure) throw error;
    throw new BenchFailure(`${label}: queue() threw: ${describe(error)}`, { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}
