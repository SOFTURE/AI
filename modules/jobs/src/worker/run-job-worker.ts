// The worker loop: enqueues the due runs of the schedules among its queues, reads which of its queues have due jobs
// (one statement a round), claims them, up to each queue's concurrency and its pool's, runs them, keeps their leases alive, checks schedule health for the
// app's hook once a minute, prunes old jobs and runs once an hour, and on abort stops claiming, waits the grace period and
// releases what is still running. A short database outage is logged as `info`, a lasting one or any other failure as
// `error`.
import { hostname } from "node:os";
import { systemClock, type Clock, type SoftureConfig } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import type { JobHandlers } from "../handlers.js";
import { claimJobs, releaseJob, type ClaimedJob } from "../server/claim.js";
import type { JobsContext } from "../server/context.js";
import { createDatabaseOutage, type DatabaseOutage } from "../server/database-outage.js";
import { checkHandlers } from "../server/handler-check.js";
import { startLeasedRun, type LeasedRun } from "../server/leased-run.js";
import { consoleJobsLogger, type JobsLogger } from "../server/logger.js";
import { getJobsOptions, getQueue } from "../server/options.js";
import { countFreeClaims, listClaimableQueues } from "../server/pools.js";
import { checkRoundScheduleStates, enqueueRoundSchedules, pruneRound } from "../server/round.js";
import { getScheduleNames } from "../server/schedules.js";
import { createHealthFile } from "./health.js";

const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
/** How often the loop compares schedule health with what `onScheduleStateChanged` last reported. */
const SCHEDULE_CHECK_INTERVAL_MS = 60 * 1000;
/** How long an unavailable database is logged as `info` before its failures are logged as `error` again. */
const DATABASE_OUTAGE_TOLERANCE_MS = 60 * 1000;

export interface RunJobWorkerOptions {
  /** The worker's own database handle (`openCommandDatabase`), with a pool of at least the summed concurrency + 1. */
  readonly db: Queryable;
  readonly config: SoftureConfig;
  readonly handlers: JobHandlers;
  /** Abort to stop: no new claims, running jobs get `shutdownGraceMs`, then they are released. */
  readonly signal: AbortSignal;
  /** Only these queues; default every configured queue with a handler. */
  readonly queues?: readonly string[];
  readonly logger?: JobsLogger;
  readonly clock?: Clock;
  /** Stored in `locked_by`; default `<hostname>:<pid>`. */
  readonly workerId?: string;
  /** In [0, 1): the jitter of retry delays. */
  readonly random?: () => number;
  /** How often a running job's lease is extended; default the queue's `heartbeatSeconds`, else a third of its `leaseSeconds`. */
  readonly heartbeatMs?: number;
  /**
   * A file the loop touches after each round whose claims reached the database (removed at start and after a clean
   * stop), for a health check of the loop: `checkJobWorkerHealth`. Default none.
   */
  readonly healthFile?: string;
  /**
   * How long failures caused by an unavailable database (SQLSTATE 57P01 to 57P03 or class 08, a refused or closed
   * connection: `isDatabaseUnavailableError`) are logged as `info`, counted from the first failure of the outage;
   * after that, and for any other failure, they are logged as `error`. Default 60 000; `0` logs every one as `error`.
   */
  readonly databaseOutageToleranceMs?: number;
}

/**
 * Runs until `signal` aborts, then resolves once every job finished or was released. Throws before starting on a
 * handler for an unknown queue or when no queue has a handler. Database failures while claiming or recording are
 * logged and retried on the next round: a database restart does not end the worker. A round stops claiming at the first
 * failure caused by an unavailable database.
 */
export async function runJobWorker(options: RunJobWorkerOptions): Promise<void> {
  const jobsOptions = getJobsOptions(options.config);
  const queues = checkHandlers(jobsOptions, options.handlers, options.queues);
  if (queues.length === 0) {
    throw new Error("@softure-ai/jobs: the worker has no queue to run; pass a handler for at least one configured queue");
  }
  const logger = options.logger ?? consoleJobsLogger;
  const ctx: JobsContext = { db: options.db, clock: options.clock ?? systemClock, config: options.config };
  const workerId = options.workerId ?? `${hostname()}:${String(process.pid)}`;
  const random = options.random ?? Math.random;
  const outage = createDatabaseOutage({
    clock: ctx.clock,
    logger,
    toleranceMs: options.databaseOutageToleranceMs ?? DATABASE_OUTAGE_TOLERANCE_MS,
  });
  const running = new Map<string, Set<LeasedRun>>(queues.map((queue) => [queue, new Set()]));
  const wakeUp = createWakeUp();
  let lastPruneAt = Number.NEGATIVE_INFINITY;
  let lastScheduleCheckAt = Number.NEGATIVE_INFINITY;
  // Per schedule, the latest period this worker already settled (enqueued, or found taken), so it writes once per period.
  const settledSlots = new Map<string, number>();
  const scheduleNames = getScheduleNames(jobsOptions, queues);

  const idle = Object.keys(jobsOptions.queues).filter((queue) => !queues.includes(queue));
  if (idle.length > 0 && options.queues === undefined) {
    logger.warn("configured queues without a handler are not run by this worker", { queues: idle.join(", ") });
  }
  const healthFile = options.healthFile === undefined ? undefined : createHealthFile(options.healthFile, logger);
  // A file left by an earlier run of the same container must not pass the check before this loop ran a round.
  healthFile?.remove();
  logger.info("worker started", { workerId, queues: queues.join(", ") });

  const roundOptions = { logger, outage };
  const start = (claimed: ClaimedJob): LeasedRun =>
    startLeasedRun(ctx, claimed, {
      handlers: options.handlers,
      logger,
      outage,
      random,
      ...(options.heartbeatMs === undefined ? {} : { heartbeatMs: options.heartbeatMs }),
      onSettled: (run) => {
        running.get(claimed.job.queue)?.delete(run);
        wakeUp.wake();
      },
    });

  while (!options.signal.aborted) {
    await enqueueRoundSchedules(ctx, scheduleNames, settledSlots, roundOptions);
    if (ctx.clock.now().getTime() - lastScheduleCheckAt >= SCHEDULE_CHECK_INTERVAL_MS) {
      lastScheduleCheckAt = ctx.clock.now().getTime();
      await checkRoundScheduleStates(ctx, roundOptions);
    }
    let isClaimFailed = false;
    let order: readonly string[] = [];
    try {
      // One read names the queues with something to claim, so an idle round costs the same with 3 queues or 60.
      order = await listClaimableQueues(ctx, queues, running);
      outage.recover();
    } catch (error) {
      // Without the list a pool could start a younger job first: this round claims nothing.
      isClaimFailed = true;
      outage.fail("could not claim jobs", { error });
    }
    for (const queue of order) {
      const slots = running.get(queue) ?? new Set<LeasedRun>();
      const free = countFreeClaims(jobsOptions, queue, running);
      if (free <= 0 || options.signal.aborted) continue;
      try {
        const claimed = await claimJobs(ctx, { queue, limit: free, workerId, logger, random });
        outage.recover();
        for (const job of claimed) slots.add(start(job));
      } catch (error) {
        isClaimFailed = true;
        // With the database gone, the other queues fail the same way: they wait for the next round.
        if (outage.fail("could not claim jobs", { queue, error })) break;
      }
    }
    if (ctx.clock.now().getTime() - lastPruneAt >= PRUNE_INTERVAL_MS) {
      lastPruneAt = ctx.clock.now().getTime();
      await pruneRound(ctx, roundOptions);
    }
    if (!isClaimFailed) healthFile?.touch();
    await wakeUp.wait(jobsOptions.pollIntervalMs, options.signal);
  }

  await stop(running, { ctx, logger, outage, graceMs: jobsOptions.shutdownGraceMs });
  healthFile?.remove();
  logger.info("worker stopped", { workerId });
}

/**
 * Hands the running jobs of `shutdown: "release"` queues back at once, waits for the rest (and for the handlers just
 * aborted to settle) up to the grace period, then aborts and releases what is still running. A job leaves `running`
 * when its attempt settles, so what is still there after the grace period is unfinished.
 */
async function stop(
  running: ReadonlyMap<string, Set<LeasedRun>>,
  options: { ctx: JobsContext; logger: JobsLogger; outage: DatabaseOutage; graceMs: number },
): Promise<void> {
  const jobs = [...running.values()].flatMap((slots) => [...slots]);
  if (jobs.length === 0) return;
  options.logger.info("worker stopping; waiting for running jobs", { running: jobs.length, graceMs: options.graceMs });
  const jobsOptions = getJobsOptions(options.ctx.config);
  const handBack = jobs.filter((job) => getQueue(jobsOptions, job.claimed.job.queue).shutdown === "release");
  for (const job of handBack) await release(job, { ...options, message: "job handed back for the next worker" });

  let timer: NodeJS.Timeout | undefined;
  const grace = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, options.graceMs);
  });
  await Promise.race([Promise.all(jobs.map((job) => job.done)), grace]);
  clearTimeout(timer);

  const unfinished = [...running.values()].flatMap((slots) => [...slots]).filter((job) => !handBack.includes(job));
  for (const job of unfinished) await release(job, { ...options, message: "job released for another worker" });
}

/** Aborts a running job's handler and makes the job pending again with its attempt given back (fenced by its claim). */
async function release(job: LeasedRun, options: { ctx: JobsContext; logger: JobsLogger; outage: DatabaseOutage; message: string }): Promise<void> {
  job.controller.abort();
  try {
    const isReleased = await releaseJob(options.ctx, job.claimed);
    options.outage.recover();
    if (isReleased) options.logger.info(options.message, { queue: job.claimed.job.queue, jobId: job.claimed.job.id });
  } catch (error) {
    options.outage.fail("could not release a job; it runs again when its lease ends", { queue: job.claimed.job.queue, jobId: job.claimed.job.id, error });
  }
}

/** A sleep that a finished job (a free slot) or the abort signal cuts short. */
function createWakeUp(): { wake: () => void; wait: (ms: number, signal: AbortSignal) => Promise<void> } {
  let pending: (() => void) | undefined;
  let isWoken = false;
  return {
    wake: () => {
      isWoken = true;
      pending?.();
    },
    wait: (ms, signal) =>
      new Promise<void>((resolve) => {
        if (isWoken || signal.aborted) {
          isWoken = false;
          resolve();
          return;
        }
        const finish = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", finish);
          pending = undefined;
          isWoken = false;
          resolve();
        };
        const timer = setTimeout(finish, ms);
        signal.addEventListener("abort", finish, { once: true });
        pending = finish;
      }),
  };
}
