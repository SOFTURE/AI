// What the health route remembers for the life of the process: whether every check has passed once (then the steady
// checks are skipped) and how many warm-ups are running (then the route answers "starting"). It lives on globalThis
// under a `Symbol.for` key: the app starts a warm-up from `instrumentation.ts`, a separate server bundle from the
// route, and `next dev` re-evaluates modules on every change.
const STATE_KEY = Symbol.for("@softure-ai/ops/health-state");

interface HealthState {
  passed: boolean;
  warmUps: number;
}

type StateHost = Record<typeof STATE_KEY, HealthState | undefined>;

const host = globalThis as unknown as StateHost;

function getState(): HealthState {
  return (host[STATE_KEY] ??= { passed: false, warmUps: 0 });
}

/** Whether one health run of this process ran every check and every check passed. */
export function hasHealthPassed(): boolean {
  return getState().passed;
}

export function markHealthPassed(): void {
  getState().passed = true;
}

/** Whether a warm-up (`runWarmUp`) is running in this process: the health route then answers 503 "starting". */
export function isWarmingUp(): boolean {
  return getState().warmUps > 0;
}

export function beginWarmUp(): void {
  getState().warmUps += 1;
}

export function endWarmUp(): void {
  const state = getState();
  state.warmUps = Math.max(0, state.warmUps - 1);
}

/** Forgets the first pass and any running warm-up, as in a fresh process. For tests. */
export function resetHealthState(): void {
  host[STATE_KEY] = undefined;
}
