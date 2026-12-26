// Overlapping queries on one pg client (issue #2088). pg 8 queues a query asked of a client that is still running one
// and prints a deprecation once per process; pg 9 refuses it. The warning alone hides how often it happens, so the
// probe counts every overlap on the client class's prototype and also collects the driver's warning.

/** The start of the message pg 8 prints when `client.query()` is called on a client that is already running one. */
export const QUERY_OVERLAP_WARNING = "Calling client.query() when the client is already executing a query";

/** A client class whose instances inherit `query` from its prototype, e.g. `pg.Client` (or `pg.native.Client`). */
export interface WatchableClientClass {
  readonly prototype: object;
}

/** What `watchQueryOverlaps` saw so far. */
export interface QueryOverlapWatch {
  /** Calls made while the same client still had a promise-form call in flight. */
  readonly overlaps: number;
  /** The driver's overlap deprecations emitted while watching (Node emits it at most once per process). */
  readonly warnings: readonly string[];
  /** Puts the prototype's `query` back and stops listening for warnings. */
  readonly stop: () => void;
}

type QueryMethod = (this: object, ...args: unknown[]) => unknown;

const watched = new WeakSet<object>();

/**
 * Starts counting overlapping calls on `Client.prototype.query` (pass `pg.Client`) and collecting pg's overlap
 * deprecation. A call overlaps when the same client still has a promise-form call in flight; the callback form is
 * counted when it overlaps but is not tracked as in flight. Call `stop()` when done, e.g. in `afterEach`, and assert
 * `overlaps` and `warnings` (`[]` and `0`), so a test file fails on a call pg 9 would refuse.
 * Throws when the prototype has no `query` or a watch on it is already running.
 */
export function watchQueryOverlaps(Client: WatchableClientClass): QueryOverlapWatch {
  const prototype = Client.prototype as { query?: unknown };
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "query");
  const original = descriptor?.value as QueryMethod | undefined;
  if (typeof original !== "function") {
    throw new Error("watchQueryOverlaps: the class has no query method on its prototype; pass pg.Client");
  }
  if (watched.has(prototype)) {
    throw new Error("watchQueryOverlaps: a watch on this class is already running; stop it first");
  }
  watched.add(prototype);

  const inFlight = new WeakMap<object, number>();
  const warnings: string[] = [];
  let overlaps = 0;

  const watching: QueryMethod = function (this: object, ...args) {
    const running = inFlight.get(this) ?? 0;
    if (running > 0) overlaps += 1;
    const result = original.apply(this, args);
    if (result instanceof Promise) {
      inFlight.set(this, running + 1);
      const settle = (): void => {
        inFlight.set(this, (inFlight.get(this) ?? 1) - 1);
      };
      void result.then(settle, settle);
    }
    return result;
  };
  const onWarning = (warning: Error): void => {
    if (warning.message.includes(QUERY_OVERLAP_WARNING)) warnings.push(warning.message);
  };

  Object.defineProperty(prototype, "query", { ...descriptor, value: watching });
  process.on("warning", onWarning);
  let isStopped = false;

  return {
    get overlaps() {
      return overlaps;
    },
    warnings,
    stop: () => {
      if (isStopped) return;
      isStopped = true;
      Object.defineProperty(prototype, "query", descriptor as PropertyDescriptor);
      process.off("warning", onWarning);
      watched.delete(prototype);
    },
  };
}

