// Task pool settings from the environment: read once at start, clamped, with defaults.
import { availableParallelism } from "node:os";

/** The settings `createTaskPool` takes from the environment. */
export interface TaskPoolSettings {
  /** Worker threads, 1 to 4. Default: the cores but one, at most 4. */
  readonly workers: number;
  /** A task running longer is stopped, 1 s to 10 min. Default 60 s. */
  readonly timeoutMs: number;
  /** An idle worker is stopped after this, 1 s to 1 h. Default 60 s. */
  readonly idleMs: number;
  /** Tasks one owner may have waiting, 1 to 100. Default 10. */
  readonly maxQueuedPerOwner: number;
}

/** The environment variables `readTaskPoolSettings` reads, after the prefix. */
export const TASK_POOL_SETTING_NAMES = {
  workers: "WORKERS",
  timeoutMs: "TIMEOUT_MS",
  idleMs: "IDLE_MS",
  maxQueuedPerOwner: "MAX_QUEUED_PER_OWNER",
} as const satisfies Record<keyof TaskPoolSettings, string>;

const LIMITS: Record<keyof TaskPoolSettings, { readonly min: number; readonly max: number }> = {
  workers: { min: 1, max: 4 },
  timeoutMs: { min: 1_000, max: 600_000 },
  idleMs: { min: 1_000, max: 3_600_000 },
  maxQueuedPerOwner: { min: 1, max: 100 },
};

/**
 * Reads `<prefix>WORKERS`, `<prefix>TIMEOUT_MS`, `<prefix>IDLE_MS` and `<prefix>MAX_QUEUED_PER_OWNER` (default prefix
 * `TASK_POOL_`). A missing or non-integer value takes its default; a value out of range is clamped to it.
 */
export function readTaskPoolSettings(
  env: Readonly<Record<string, string | undefined>> = process.env,
  prefix = "TASK_POOL_",
): TaskPoolSettings {
  const defaults: TaskPoolSettings = {
    workers: clamp(availableParallelism() - 1, LIMITS.workers),
    timeoutMs: 60_000,
    idleMs: 60_000,
    maxQueuedPerOwner: 10,
  };
  const read = (key: keyof TaskPoolSettings): number => {
    const raw = env[`${prefix}${TASK_POOL_SETTING_NAMES[key]}`]?.trim();
    if (raw === undefined || !/^-?\d+$/.test(raw)) return defaults[key];
    return clamp(Number(raw), LIMITS[key]);
  };
  return {
    workers: read("workers"),
    timeoutMs: read("timeoutMs"),
    idleMs: read("idleMs"),
    maxQueuedPerOwner: read("maxQueuedPerOwner"),
  };
}

function clamp(value: number, limits: { readonly min: number; readonly max: number }): number {
  return Math.min(limits.max, Math.max(limits.min, value));
}
