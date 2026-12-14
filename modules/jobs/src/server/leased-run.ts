// One claimed job run under its lease: the handler runs while a chain of timers extends the lease, aborts the handler
// when the lease is lost, runs out while it cannot be extended, or an operator cancels, and logs a failed recording.
// The Node worker loop, the Workers tick and runDueJobs start every job through here.
import type { JobHandlers } from "../handlers.js";
import { JobCancelledError } from "../progress.js";
import { heartbeatJob, type ClaimedJob } from "./claim.js";
import type { JobsContext } from "./context.js";
import type { DatabaseOutage } from "./database-outage.js";
import type { JobsLogger } from "./logger.js";
import { getJobsOptions, getQueue } from "./options.js";
import type { JobQueueOptions } from "../options.js";
import type { JobOutcome } from "../contract.js";
import { runClaimedJob } from "./process.js";

/** A lease is extended three times per lease period, so one slow write does not lose it. */
const HEARTBEATS_PER_LEASE = 3;
/** The first retry of a failed extension; each further one waits twice as long, up to the beat. */
const FIRST_RETRY_MS = 1000;

export interface LeasedRun {
  readonly claimed: ClaimedJob;
  readonly controller: AbortController;
  /** The recorded outcome; rejects when the recording failed (the failure is also logged). */
  readonly outcome: Promise<JobOutcome>;
  /** Settles when the attempt is recorded (or its recording failed and was logged); never rejects. */
  readonly done: Promise<void>;
}

export interface StartLeasedRunOptions {
  readonly handlers: JobHandlers;
  readonly logger: JobsLogger;
  readonly outage: DatabaseOutage;
  readonly random: () => number;
  /** How often the lease is extended; default the queue's `heartbeatSeconds`, else a third of its `leaseSeconds`. */
  readonly heartbeatMs?: number;
  /** Called once the attempt settled, after the lease timer stopped. */
  readonly onSettled: (run: LeasedRun) => void;
}

/** How often a claimed job's lease is extended: the caller's period, the queue's `heartbeatSeconds`, a third of the lease. */
export function getHeartbeatMs(queue: JobQueueOptions, heartbeatMs: number | undefined): number {
  if (heartbeatMs !== undefined) return heartbeatMs;
  if (queue.heartbeatSeconds !== undefined) return queue.heartbeatSeconds * 1000;
  return (queue.leaseSeconds * 1000) / HEARTBEATS_PER_LEASE;
}

/**
 * Runs the handler while a chain of timers extends the lease. A beat that comes after the lease end (the event loop was
 * held by synchronous work or a starved CPU) still asks for the extension: the write is fenced by the claim, so it is
 * granted only while no other claim took the job, and the handler goes on. The handler is aborted when the extension
 * finds the job taken, when an operator cancels, and at the lease end while an extension hangs or has failed since the
 * last one granted. A failed extension is tried again after a second, then twice as long each time, up to the beat.
 */
export function startLeasedRun(ctx: JobsContext, claimed: ClaimedJob, options: StartLeasedRunOptions): LeasedRun {
  const { logger, outage } = options;
  const controller = new AbortController();
  const queue = getQueue(getJobsOptions(ctx.config), claimed.job.queue);
  const leaseMs = queue.leaseSeconds * 1000;
  const heartbeatMs = getHeartbeatMs(queue, options.heartbeatMs);
  const fields = { queue: claimed.job.queue, jobId: claimed.job.id };
  // When the lease ends as far as this process knows: the claim's lease, then each extension from the moment it was
  // asked for (the database sets it a little later, so this end is never later than the stored one).
  let leaseEndsAt = claimed.job.lockedUntil?.getTime() ?? ctx.clock.now().getTime() + leaseMs;
  let isHeartbeatInFlight = false;
  // Failures since the last extension granted: while there are any, the lease end aborts the handler.
  let failures = 0;
  let timer: NodeJS.Timeout | undefined;
  let isSettled = false;

  const abortPastLease = (): boolean => {
    if (controller.signal.aborted || ctx.clock.now().getTime() < leaseEndsAt) return false;
    logger.warn("job lease ran out while it could not be extended; its handler is aborted", fields);
    controller.abort();
    return true;
  };
  const schedule = (delayMs: number): void => {
    clearTimeout(timer);
    if (controller.signal.aborted) return;
    timer = setTimeout(beat, delayMs);
  };
  const getRetryMs = (): number => Math.min(heartbeatMs, FIRST_RETRY_MS * 2 ** (failures - 1));
  function beat(): void {
    // A hanging extension, or one that failed since the last grant, cannot keep the job past its lease: another
    // worker may claim it, so the handler stops instead of running twice.
    if (isHeartbeatInFlight || failures > 0) {
      if (abortPastLease()) return;
      if (isHeartbeatInFlight) {
        schedule(heartbeatMs);
        return;
      }
    }
    isHeartbeatInFlight = true;
    const askedAt = ctx.clock.now().getTime();
    const lateMs = askedAt - leaseEndsAt;
    heartbeatJob(ctx, claimed).then(
      (state) => {
        isHeartbeatInFlight = false;
        outage.recover();
        // An answer that comes after the attempt settled or the handler was stopped changes nothing.
        if (isSettled || controller.signal.aborted) return;
        if (state === "held") {
          failures = 0;
          leaseEndsAt = askedAt + leaseMs;
          if (lateMs >= 0) logger.warn("job lease extended after its worker was held; its handler goes on", { ...fields, lateMs });
          schedule(heartbeatMs);
          return;
        }
        if (state === "cancel_requested") {
          logger.info("job cancelled by an operator; its handler is aborted", fields);
          controller.abort(new JobCancelledError());
          return;
        }
        logger.warn("job lease lost; its handler is aborted", fields);
        controller.abort();
      },
      (error: unknown) => {
        isHeartbeatInFlight = false;
        if (isSettled) return;
        failures += 1;
        outage.fail("could not extend a job lease", { ...fields, error });
        abortPastLease();
        schedule(getRetryMs());
      },
    );
    // The next beat is due whatever this one answers (an answer reschedules it): a hanging extension is checked
    // against the lease end.
    schedule(heartbeatMs);
  }
  schedule(heartbeatMs);
  const outcome = runClaimedJob(ctx, claimed, { handlers: options.handlers, logger, signal: controller.signal, random: options.random });
  const done = outcome
    .then(
      (recorded) => {
        outage.recover();
        if (recorded.kind === "stale") logger.warn("job outcome not recorded: the job was taken over or released", { queue: claimed.job.queue, jobId: claimed.job.id });
      },
      (error: unknown) => {
        outage.fail("could not record a job outcome; it runs again when its lease ends", { queue: claimed.job.queue, jobId: claimed.job.id, error });
      },
    )
    .finally(() => {
      isSettled = true;
      clearTimeout(timer);
      options.onSettled(run);
    });
  const run: LeasedRun = { claimed, controller, outcome, done };
  return run;
}
