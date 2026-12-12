"use client";

// The side of a screen that shows work in progress: polls the app's change route (`createJobsChangeRoute`) and calls
// the app back when a job changed, so the screen re-reads its data only then (a list of builds, a page whose render
// runs). The first answer is the baseline. A changed version calls `onChange`; so does, once, a queue that fell idle
// since the last call, so a change that landed before the baseline still reaches the screen when the work ends.
// Polling pauses while the tab is hidden, polls at once when it shows again or the browser comes back online, and
// backs off after a failure. The answer is checked at the boundary: a body that is not a change is ignored.
import { useEffect, useRef } from "react";
import { z } from "zod";

const DEFAULT_INTERVAL_MS = 3000;
const DEFAULT_MAX_INTERVAL_MS = 30_000;
/** The shortest time limit of one poll; a larger `maxIntervalMs` raises it. */
const MIN_POLL_TIMEOUT_MS = 10_000;
/** Growth of the interval per failed poll. */
const FAILURE_GROWTH = 2;

const jobsChangeSchema = z.object({ version: z.string(), active: z.number().int().nonnegative() });

export interface UseJobsChangeOptions {
  /** Called when a job changed since the last answer, and once when the queue falls idle; the screen re-reads here. */
  readonly onChange: () => void;
  /** The app's change route; default `/api/jobs/change`. */
  readonly url?: string;
  /** The interval between polls; default 3000 ms. */
  readonly intervalMs?: number;
  /** The longest interval a run of failed polls reaches; default 30 000 ms. */
  readonly maxIntervalMs?: number;
}

/** One poll of the change route, aborted after `timeoutMs` or when `stop` aborts; an abort rejects like a network failure. */
async function fetchChange(target: string, stop: AbortSignal, timeoutMs: number): Promise<{ response: Response; body: unknown }> {
  const poll = new AbortController();
  const abort = () => poll.abort();
  const timer = setTimeout(abort, timeoutMs);
  stop.addEventListener("abort", abort);
  if (stop.aborted) abort();
  try {
    const response = await fetch(target, { cache: "no-store", headers: { accept: "application/json" }, signal: poll.signal });
    const body: unknown = await response.json().catch(() => null);
    return { response, body };
  } finally {
    clearTimeout(timer);
    stop.removeEventListener("abort", abort);
  }
}

/**
 * Re-reads a screen when its background work changes: `useJobsChange({ onChange: () => router.refresh() })`, rendered
 * only while the screen shows something at work. Stops on a 401 (the session ended).
 */
export function useJobsChange(options: UseJobsChangeOptions): void {
  const target = options.url ?? "/api/jobs/change";
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const maxIntervalMs = Math.max(options.maxIntervalMs ?? DEFAULT_MAX_INTERVAL_MS, intervalMs);
  const pollTimeoutMs = Math.max(maxIntervalMs, MIN_POLL_TIMEOUT_MS);
  // The newest callback, so a new function on every render neither restarts the polling nor calls a stale one.
  const onChange = useRef(options.onChange);
  useEffect(() => {
    onChange.current = options.onChange;
  });

  useEffect(() => {
    let isStopped = false;
    let isInFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delayMs = intervalMs;
    let lastVersion: string | null = null;
    let isSettled = false;
    const controller = new AbortController();

    const schedule = () => {
      clearTimeout(timer);
      if (isStopped || document.visibilityState === "hidden") return;
      timer = setTimeout(() => void poll(), delayMs);
    };
    const see = (version: string, active: number) => {
      const isChanged = lastVersion !== null && version !== lastVersion;
      const isFirstIdle = active === 0 && !isSettled;
      lastVersion = version;
      if (isChanged || isFirstIdle) {
        isSettled = active === 0;
        onChange.current();
      }
    };
    const poll = async () => {
      if (isStopped || isInFlight || document.visibilityState === "hidden") return;
      isInFlight = true;
      try {
        const { response, body } = await fetchChange(target, controller.signal, pollTimeoutMs);
        if (isStopped) return;
        if (response.status === 401) {
          isStopped = true;
          return;
        }
        const parsed = jobsChangeSchema.safeParse(body);
        if (!response.ok || !parsed.success) {
          delayMs = Math.min(delayMs * FAILURE_GROWTH, maxIntervalMs);
          return;
        }
        delayMs = intervalMs;
        see(parsed.data.version, parsed.data.active);
      } catch {
        delayMs = Math.min(delayMs * FAILURE_GROWTH, maxIntervalMs);
      } finally {
        isInFlight = false;
        schedule();
      }
    };
    const resume = () => {
      if (isStopped || document.visibilityState === "hidden") return;
      clearTimeout(timer);
      delayMs = intervalMs;
      void poll();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    void poll();

    return () => {
      isStopped = true;
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [target, intervalMs, maxIntervalMs, pollTimeoutMs]);
}
