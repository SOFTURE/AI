// The start gate of a fresh server: in a standalone Next.js server the first request of each page loads its modules
// (0.6 to 1.5 s, against about 0.1 s afterwards). The app starts `runWarmUp` without awaiting it (from
// `instrumentation.ts`, which runs before the server listens); until it ends `isWarmingUp()` is true and the health
// route answers 503 "starting", so the container health check and the proxy send no traffic to a cold server.
//
// Which paths to warm and how to open a session for them stay in the app: it passes them as a plan.
import { errorLogLabel } from "@softure-ai/core";
import { beginWarmUp, endWarmUp } from "./health-state.js";

export type OpsLogFields = Readonly<Record<string, unknown>> & { readonly error?: unknown };

/** Where ops reports. A subset of `@softure-ai/observability`'s `Logger`, so `createLogger("ops")` fits as it is. */
export interface OpsLogger {
  info(message: string, fields?: OpsLogFields): void;
  warn(message: string, fields?: OpsLogFields): void;
}

export interface WarmUpRequest {
  /** A path of the app, with its query, e.g. `/dashboard`. Resolved against `baseUrl`. */
  readonly path: string;
  readonly method?: "GET" | "HEAD";
  /** E.g. the session cookie the plan opened. */
  readonly headers?: Readonly<Record<string, string>>;
  /** The statuses that count as warmed. Default: 200 to 399 (redirects are not followed). */
  readonly expect?: readonly number[];
}

export interface WarmUpPlan {
  /** Requested one after another, in this order. */
  readonly requests: readonly WarmUpRequest[];
  /** Ends what the plan opened (e.g. signs the warm-up session out). Runs once, after the requests. */
  readonly close?: () => Promise<void>;
}

export interface WarmUpOptions {
  /** Where this process serves, e.g. `http://127.0.0.1:3000`. */
  readonly baseUrl: string;
  /** Builds the plan once the server answers, so it may sign in through the server itself. */
  readonly openPlan: (baseUrl: string) => Promise<WarmUpPlan>;
  /** Default: one line on the console. */
  readonly logger?: OpsLogger;
  /** The path polled until the server answers anything. Default: `/api/health` (it answers "starting" for free). */
  readonly readyPath?: string;
  /** How long one request may take. Default: 15 000 ms. */
  readonly requestTimeoutMs?: number;
  /** How long the whole warm-up may take, waiting included; keep the image's `--start-period` above it. Default: 60 000 ms. */
  readonly totalTimeoutMs?: number;
  /** How often the ready path is polled. Default: 250 ms. */
  readonly readyIntervalMs?: number;
}

export interface WarmUpSummary {
  readonly durationMs: number;
  /** Requests answered with an expected status. */
  readonly warmed: number;
  /** Requests answered with another status, timed out or refused. */
  readonly failed: number;
  /** Requests of the plan not made because the total limit ran out. A plan that never opened counts nothing (see the log's `problem`). */
  readonly skipped: number;
}

const PREFIX = "@softure-ai/ops:";
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
const DEFAULT_TOTAL_TIMEOUT_MS = 60_000;
const DEFAULT_READY_PATH = "/api/health";
const DEFAULT_READY_INTERVAL_MS = 250;

export const consoleOpsLogger: OpsLogger = {
  info: (message, fields) => console.log(formatLine(message, fields)),
  warn: (message, fields) => console.warn(formatLine(message, fields)),
};

/**
 * Warms a fresh server: waits until it answers, opens the app's plan, requests each path once, closes the plan and
 * logs one line `server.warmed_up` (duration, warmed, failed, skipped). Never rejects; every step is bounded by
 * `totalTimeoutMs`. The health route answers 503 "starting" until it resolves.
 */
export async function runWarmUp(options: WarmUpOptions): Promise<WarmUpSummary> {
  beginWarmUp();
  const logger = options.logger ?? consoleOpsLogger;
  const started = performance.now();
  const deadline = started + (options.totalTimeoutMs ?? DEFAULT_TOTAL_TIMEOUT_MS);
  const remaining = () => deadline - performance.now();
  let summary: WarmUpSummary = { durationMs: 0, warmed: 0, failed: 0, skipped: 0 };
  let problem: string | undefined;
  let cause: unknown;
  try {
    const outcome = await warmUp(options, remaining);
    summary = { durationMs: 0, ...outcome.counts };
    problem = outcome.problem;
    cause = outcome.cause;
  } catch (error) {
    // `warmUp` handles its own failures; this guards the promise that must never reject.
    problem = "warm_up_failed";
    cause = error;
  } finally {
    endWarmUp();
  }
  summary = { ...summary, durationMs: Math.round(performance.now() - started) };
  const fields = { ...summary, ...(problem === undefined ? {} : { problem }), ...(cause === undefined ? {} : { error: cause }) };
  if (problem === undefined && summary.failed === 0 && summary.skipped === 0) {
    logger.info("server.warmed_up", fields);
  } else {
    logger.warn("server.warmed_up", fields);
  }
  return summary;
}

interface Counts {
  warmed: number;
  failed: number;
  skipped: number;
}

interface WarmUpOutcome {
  readonly counts: Counts;
  readonly problem?: string;
  readonly cause?: unknown;
}

async function warmUp(options: WarmUpOptions, remaining: () => number): Promise<WarmUpOutcome> {
  const counts: Counts = { warmed: 0, failed: 0, skipped: 0 };
  const isReady = await waitUntilAnswering(options, remaining);
  if (!isReady) {
    return { counts, problem: "server_not_answering" };
  }

  let plan: WarmUpPlan;
  try {
    plan = await withinTime(options.openPlan(options.baseUrl), remaining());
  } catch (error) {
    return { counts, problem: "plan_not_opened", cause: error };
  }

  const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  for (const request of plan.requests) {
    const timeLeft = remaining();
    if (timeLeft <= 0) {
      counts.skipped += 1;
      continue;
    }
    if (await isWarmed(options.baseUrl, request, Math.min(requestTimeoutMs, timeLeft))) {
      counts.warmed += 1;
    } else {
      counts.failed += 1;
    }
  }

  if (plan.close !== undefined) {
    try {
      await withinTime(plan.close(), Math.max(remaining(), requestTimeoutMs));
    } catch (error) {
      return { counts, problem: "plan_not_closed", cause: error };
    }
  }
  return { counts };
}

/** Polls the ready path until the server answers with any status, or time runs out. */
async function waitUntilAnswering(options: WarmUpOptions, remaining: () => number): Promise<boolean> {
  const url = new URL(options.readyPath ?? DEFAULT_READY_PATH, options.baseUrl);
  const interval = options.readyIntervalMs ?? DEFAULT_READY_INTERVAL_MS;
  while (remaining() > 0) {
    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal: timeoutSignal(Math.min(remaining(), DEFAULT_REQUEST_TIMEOUT_MS)),
      });
      await response.body?.cancel();
      return true;
    } catch {
      // Not listening yet (connection refused) or no answer in time: poll again.
    }
    await sleep(Math.max(0, Math.min(interval, remaining())));
  }
  return false;
}

async function isWarmed(baseUrl: string, request: WarmUpRequest, timeoutMs: number): Promise<boolean> {
  try {
    const response = await fetch(new URL(request.path, baseUrl), {
      method: request.method ?? "GET",
      headers: request.headers,
      redirect: "manual",
      signal: timeoutSignal(timeoutMs),
    });
    // A streamed page renders while it is read: read it to the end, so the whole page is warm.
    await response.arrayBuffer();
    return request.expect === undefined ? response.status >= 200 && response.status < 400 : request.expect.includes(response.status);
  } catch {
    return false;
  }
}

/** `AbortSignal.timeout` takes whole milliseconds only (a fraction throws `ERR_OUT_OF_RANGE`). */
function timeoutSignal(ms: number): AbortSignal {
  return AbortSignal.timeout(Math.max(1, Math.ceil(ms)));
}

function withinTime<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${String(Math.round(timeoutMs))} ms`)), Math.max(0, timeoutMs));
  });
  return Promise.race([promise, timedOut]).finally(() => clearTimeout(timer));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatLine(message: string, fields: OpsLogFields | undefined): string {
  if (fields === undefined) return `${PREFIX} ${message}`;
  const { error, ...rest } = fields;
  const parts = Object.entries(rest).map(([key, value]) => `${key}=${typeof value === "string" ? value : String(JSON.stringify(value))}`);
  if (error !== undefined) parts.push(`error=${errorLogLabel(error)}`);
  return parts.length === 0 ? `${PREFIX} ${message}` : `${PREFIX} ${message} ${parts.join(" ")}`;
}
