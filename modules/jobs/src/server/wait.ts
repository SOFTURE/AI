// Waiting for a job in the caller's own request: a tool or an action that enqueues a job and answers with its result.
// Reads the job until it ends, with a step that starts short (a job of a few hundred milliseconds is seen soon) and
// grows (a job of a minute costs four reads a second).
import type { Job } from "../contract.js";
import { getJob } from "./admin.js";
import type { JobsContext } from "./context.js";

const DEFAULT_INTERVAL_MS = 50;
const DEFAULT_MAX_INTERVAL_MS = 250;
/** Each read waits a quarter longer than the one before, up to `maxIntervalMs`. */
const INTERVAL_GROWTH = 1.25;

export interface WaitForJobOptions {
  /** How long to wait, in real milliseconds, before answering `timeout`. */
  readonly timeoutMs: number;
  /** The wait before the second read; default 50. */
  readonly intervalMs?: number;
  /** The longest wait between two reads; default 250, at least `intervalMs`. */
  readonly maxIntervalMs?: number;
  /** Abort to stop waiting: answers `timeout` with the job as last read. */
  readonly signal?: AbortSignal;
}

export type JobWaitOutcome =
  /** The job is `succeeded`, `failed` or `cancelled`: read `job.status`. */
  | { readonly kind: "ended"; readonly job: Job }
  /** No such job: a wrong id, or it was pruned meanwhile. */
  | { readonly kind: "gone" }
  /** Still `pending` or `running` when the time was up or the signal aborted; the job goes on. */
  | { readonly kind: "timeout"; readonly job: Job };

/**
 * Reads the job until it ended, is gone, or `timeoutMs` passed (real time: the function sleeps between reads). At
 * least one read, also with `timeoutMs: 0`. Throws a `RangeError` on a negative or non-finite time or step.
 */
export async function waitForJob(ctx: JobsContext, jobId: string, options: WaitForJobOptions): Promise<JobWaitOutcome> {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const maxIntervalMs = Math.max(intervalMs, options.maxIntervalMs ?? DEFAULT_MAX_INTERVAL_MS);
  for (const [name, value] of [["timeoutMs", options.timeoutMs], ["intervalMs", intervalMs], ["maxIntervalMs", maxIntervalMs]] as const) {
    if (!Number.isFinite(value) || value < 0) throw new RangeError(`@softure-ai/jobs: waitForJob ${name} must be a finite number of milliseconds, 0 or more`);
  }
  if (intervalMs < 1) throw new RangeError("@softure-ai/jobs: waitForJob intervalMs must be at least 1");
  const deadline = Date.now() + options.timeoutMs;
  let stepMs = intervalMs;
  for (;;) {
    const job = await getJob(ctx, jobId);
    if (job === null) return { kind: "gone" };
    if (job.status !== "pending" && job.status !== "running") return { kind: "ended", job };
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0 || options.signal?.aborted === true) return { kind: "timeout", job };
    await sleep(Math.min(stepMs, remainingMs), options.signal);
    stepMs = Math.min(maxIntervalMs, stepMs * INTERVAL_GROWTH);
  }
}

/** A sleep the signal cuts short. */
function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener("abort", finish, { once: true });
  });
}
