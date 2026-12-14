// Runs every due job once, in this process, one after another: the worker's code path without the loop. For unit
// tests (`@softure-ai/jobs/testing`) and for an app that drains a queue from a cron instead of running a worker. Each job
// runs under its lease like a worker's, so a handler that outlasts one lease is not claimed and run a second time.
import type { JobHandlers } from "../handlers.js";
import { claimJobs } from "./claim.js";
import type { JobsContext } from "./context.js";
import { createDatabaseOutage } from "./database-outage.js";
import { startLeasedRun } from "./leased-run.js";
import { consoleJobsLogger, type JobsLogger } from "./logger.js";
import { getJobsOptions } from "./options.js";
import { checkHandlers } from "./handler-check.js";
import { checkScheduleStates } from "./hooks.js";
import { enqueueDueSchedules } from "./schedules.js";

const DEFAULT_MAX_JOBS = 1000;

export interface RunDueJobsOptions {
  readonly handlers: JobHandlers;
  /** Only these queues; default every queue that has a handler. */
  readonly queues?: readonly string[];
  readonly logger?: JobsLogger;
  /** Stored in `locked_by`; default `run-due-jobs`. */
  readonly workerId?: string;
  /** The jitter of retry delays, in [0, 1); tests pass `() => 0` for exact delays. */
  readonly random?: () => number;
  /** Stops after this many attempts, so a job that is due again at once cannot loop forever. Default 1000. */
  readonly maxJobs?: number;
  /** How often a running job's lease is extended; default its queue's `heartbeatSeconds`, else a third of its `leaseSeconds`. */
  readonly heartbeatMs?: number;
}

export interface RunDueJobsReport {
  readonly succeeded: number;
  /** Failed attempts with attempts left, and `pauseQueueLater` attempts (their run row is `retried` too). */
  readonly retried: number;
  readonly failed: number;
  /**
   * Attempts an operator cancelled while they ran (`requestJobCancel`). Present only when there was one, so a report
   * of a run without cancels keeps its earlier shape.
   */
  readonly cancelled?: number;
  /** Attempts whose outcome another claim had already replaced. */
  readonly stale: number;
}

/**
 * Enqueues the due runs of the schedules among its queues, then claims and runs due jobs until none is due (a retried job is due later, so it waits for the clock), then checks
 * schedule health for `onScheduleStateChanged`. Returns what happened. Throws on a handler for a queue the config does not define; database failures propagate.
 */
export async function runDueJobs(ctx: JobsContext, options: RunDueJobsOptions): Promise<RunDueJobsReport> {
  const queues = checkHandlers(getJobsOptions(ctx.config), options.handlers, options.queues);
  await enqueueDueSchedules(ctx, { queues });
  const report: { succeeded: number; retried: number; failed: number; cancelled?: number; stale: number } = { succeeded: 0, retried: 0, failed: 0, stale: 0 };
  const maxJobs = options.maxJobs ?? DEFAULT_MAX_JOBS;
  const logger = options.logger ?? consoleJobsLogger;
  const random = options.random ?? Math.random;
  // No tolerance: runDueJobs is not a long-running process that rides out a restart, so every failure is an error line.
  const outage = createDatabaseOutage({ clock: ctx.clock, logger, toleranceMs: 0 });
  let attempts = 0;
  let hasClaimed = true;
  while (hasClaimed && attempts < maxJobs) {
    hasClaimed = false;
    for (const queue of queues) {
      const [claimed] = await claimJobs(ctx, { queue, limit: 1, workerId: options.workerId ?? "run-due-jobs", logger, random });
      if (claimed === undefined) continue;
      hasClaimed = true;
      attempts += 1;
      const run = startLeasedRun(ctx, claimed, {
        handlers: options.handlers,
        logger,
        outage,
        random,
        ...(options.heartbeatMs === undefined ? {} : { heartbeatMs: options.heartbeatMs }),
        onSettled: () => undefined,
      });
      const outcome = await run.outcome;
      await run.done;
      const kind = outcome.kind === "paused" ? "retried" : outcome.kind;
      report[kind] = (report[kind] ?? 0) + 1;
      if (attempts >= maxJobs) break;
    }
  }
  await checkScheduleStates(ctx, { logger });
  return report;
}
