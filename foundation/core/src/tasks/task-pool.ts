// A small pool of worker threads for CPU-heavy tasks, so the request thread only waits for a message. The same
// scheduler runs the tasks in-process when no worker script is given (development, unit tests, CLIs).
//
// Rules: a task past its timeout stops its worker and fails; one owner never holds every worker nor queues more than
// its cap; among the tasks those rules allow, a free worker takes one whose state it already holds, and one state
// never runs on two workers at once.
import { Worker } from "node:worker_threads";
import { err, ok, type Result } from "../result.js";
import type { TaskFunction, TaskRegistry, TaskRequestMessage, TaskResponseMessage, TaskThrown } from "./protocol.js";

/** Why a task gave no value. A task that throws is a bug and rejects instead (`TaskError`). */
export type TaskPoolFailureCode =
  /** The owner already has `maxQueuedPerOwner` tasks waiting; nothing was computed. */
  | "core.task_queue_full"
  /** The task ran past `timeoutMs`; its worker was stopped and is replaced for the next task. */
  | "core.task_timeout"
  /** The worker died while running the task (out of memory, `process.exit` in the task). */
  | "core.task_worker_exited"
  /** The pool was closed before the task finished. */
  | "core.task_pool_closed";

/** How a task ended, as the tracing hook records it. */
export type TaskOutcome = "ok" | "error" | "queue_full" | "timeout" | "worker_exited" | "pool_closed";

/** The attributes the pool records on a task's span. Owner ids stay off it. */
export interface TaskSpanAttributes {
  /** Milliseconds between the call and the start on a worker. */
  readonly "task.queue_ms"?: number;
  /** Whether the worker had served the task's state before (always `false` for `run`). */
  readonly "task.warm"?: boolean;
  readonly "task.outcome"?: TaskOutcome;
}

/**
 * Wraps one task in a span named `spanName` (`<spanPrefix>.<task>`), called in the caller's context. `run` resolves
 * with the task's answer and calls `record` with attributes as they become known; with OpenTelemetry:
 * `(name, run) => tracer.startActiveSpan(name, async (span) => { try { return await run((a) => span.setAttributes(a)); } finally { span.end(); } })`.
 */
export type TraceTask = <T>(spanName: string, run: (record: (attributes: TaskSpanAttributes) => void) => Promise<T>) => Promise<T>;

interface TaskPoolCommonOptions {
  /** Worker threads (or in-process slots) that run at once, a positive whole number. */
  readonly workers: number;
  /** A task running longer is stopped: its worker is terminated and it fails with `core.task_timeout`. */
  readonly timeoutMs: number;
  /** A worker idle this long is stopped, so an idle app gives the memory back. */
  readonly idleMs: number;
  /** Tasks one owner may have waiting; past it a call fails with `core.task_queue_full`. Default 10. */
  readonly maxQueuedPerOwner?: number;
  /** States a worker is taken to hold: the last ones it served. Default 4. */
  readonly statesPerWorker?: number;
  /** The span name's prefix, `<spanPrefix>.<task>`. Default `task`. */
  readonly spanPrefix?: string;
  readonly traceTask?: TraceTask;
}

/** Options of `createTaskPool`: a worker script that calls `serveTasks`, or `null` and the tasks to run in-process. */
export type TaskPoolOptions<T extends TaskRegistry> = TaskPoolCommonOptions &
  (
    | {
        /** Path or URL of the bundled worker script; a relative path resolves against the working directory. */
        readonly workerScript: string | URL;
        readonly tasks?: undefined;
      }
    | {
        /** `null` runs every task in-process: no isolation, and a synchronous task cannot be stopped at its timeout. */
        readonly workerScript: null;
        readonly tasks: T;
      }
  );

type TaskName<T extends TaskRegistry> = keyof T & string;
type TaskArgs<T extends TaskRegistry, K extends TaskName<T>> = T[K] extends (...args: infer A) => unknown ? A : never;
type TaskValue<T extends TaskRegistry, K extends TaskName<T>> = Awaited<ReturnType<T[K]>>;

/** The answer of `run` and `runForState`. */
export type TaskPoolResult<V> = Result<V, TaskPoolFailureCode>;

export interface TaskPool<T extends TaskRegistry> {
  /** Runs task `name` for `owner` (an account, a user: whoever must not hold the pool). */
  run<K extends TaskName<T>>(owner: string, name: K, ...args: TaskArgs<T, K>): Promise<TaskPoolResult<TaskValue<T, K>>>;
  /** As `run`, for a task that builds or reads the state `stateKey`: it goes to the worker that holds that state. */
  runForState<K extends TaskName<T>>(
    owner: string,
    stateKey: string,
    name: K,
    ...args: TaskArgs<T, K>
  ): Promise<TaskPoolResult<TaskValue<T, K>>>;
  /** Fails every waiting and running task with `core.task_pool_closed` and stops the workers. */
  close(): Promise<void>;
}

/** A task threw. In worker mode it carries the task's error name and message; the stack is the worker's. */
export class TaskError extends Error {
  readonly task: string;
  readonly errorName: string;

  constructor(task: string, thrown: TaskThrown) {
    super(`Task ${task} threw ${thrown.name}: ${thrown.message}`);
    this.name = "TaskError";
    this.task = task;
    this.errorName = thrown.name;
    if (thrown.stack !== undefined) this.stack = `${this.name}: ${this.message}\n--- in the worker ---\n${thrown.stack}`;
  }
}

const DEFAULT_MAX_QUEUED_PER_OWNER = 10;
const DEFAULT_STATES_PER_WORKER = 4;
const MAX_KNOWN_IDLE_OWNERS = 1_000;

/** A runner's answer: the task's value, what it threw (a `TaskError` from a worker, the original in-process), or the worker's exit. */
type RunAnswer =
  | { readonly kind: "value"; readonly value: unknown }
  | { readonly kind: "thrown"; readonly error: unknown }
  | { readonly kind: "exited" };

/** Runs one task at a time: a worker thread, or the task functions in this thread. */
interface Runner {
  readonly isWorker: boolean;
  /** False once a worker has exited (a crash between tasks too). */
  isAlive(): boolean;
  run(request: TaskRequestMessage): Promise<RunAnswer>;
  stop(): void;
}

interface Job {
  readonly owner: string;
  readonly stateKey: string | null;
  readonly name: string;
  readonly args: readonly unknown[];
  readonly queuedAt: number;
  readonly record: (attributes: TaskSpanAttributes) => void;
  readonly settle: (outcome: TaskOutcome, answer: () => TaskPoolResult<unknown>) => void;
  readonly fail: (error: unknown) => void;
}

interface Slot {
  runner: Runner | null;
  job: Job | null;
  /** States this slot's runner served, most recent last. */
  states: string[];
  idleTimer: NodeJS.Timeout | null;
  timeoutTimer: NodeJS.Timeout | null;
  /** Bumped whenever the slot gives up its job, so a late answer is ignored. */
  generation: number;
}

/**
 * A pool of `workers` worker threads (or in-process slots when `workerScript` is `null`) that runs the tasks of
 * `T`. Throws a `RangeError` for a count or duration that is not a positive whole number.
 */
export function createTaskPool<T extends TaskRegistry>(options: TaskPoolOptions<T>): TaskPool<T> {
  const workers = requirePositiveInteger("workers", options.workers);
  const timeoutMs = requirePositiveInteger("timeoutMs", options.timeoutMs);
  const idleMs = requirePositiveInteger("idleMs", options.idleMs);
  const maxQueuedPerOwner = requirePositiveInteger("maxQueuedPerOwner", options.maxQueuedPerOwner ?? DEFAULT_MAX_QUEUED_PER_OWNER);
  const statesPerWorker = requirePositiveInteger("statesPerWorker", options.statesPerWorker ?? DEFAULT_STATES_PER_WORKER);
  const spanPrefix = options.spanPrefix ?? "task";
  const maxRunningPerOwner = Math.max(1, workers - 1);
  const startRunner: () => Runner =
    options.workerScript === null ? createInProcessStarter(options.tasks) : createWorkerStarter(options.workerScript);

  const slots: Slot[] = Array.from({ length: workers }, () => ({
    runner: null,
    job: null,
    states: [],
    idleTimer: null,
    timeoutTimer: null,
    generation: 0,
  }));
  const queues = new Map<string, Job[]>();
  const running = new Map<string, number>();
  /** The order in which owners last started a task; a smaller number was served longer ago. */
  const lastStarted = new Map<string, number>();
  let startCount = 0;
  let nextRequestId = 1;
  let isClosed = false;

  const enqueue = (owner: string, stateKey: string | null, name: string, args: readonly unknown[]): Promise<TaskPoolResult<unknown>> => {
    const execute = (record: (attributes: TaskSpanAttributes) => void): Promise<TaskPoolResult<unknown>> => {
      if (isClosed) {
        record({ "task.outcome": "pool_closed" });
        return Promise.resolve(err("core.task_pool_closed"));
      }
      const queue = queues.get(owner) ?? [];
      if (queue.length >= maxQueuedPerOwner) {
        record({ "task.outcome": "queue_full" });
        return Promise.resolve(err("core.task_queue_full"));
      }
      return new Promise<TaskPoolResult<unknown>>((resolve, reject) => {
        let isSettled = false;
        queue.push({
          owner,
          stateKey,
          name,
          args,
          queuedAt: performance.now(),
          record,
          settle: (outcome, answer) => {
            if (isSettled) return;
            isSettled = true;
            record({ "task.outcome": outcome });
            resolve(answer());
          },
          fail: (error) => {
            if (isSettled) return;
            isSettled = true;
            record({ "task.outcome": "error" });
            reject(error instanceof Error ? error : new Error(String(error)));
          },
        });
        queues.set(owner, queue);
        dispatch();
      });
    };
    if (options.traceTask === undefined) return execute(() => undefined);
    return options.traceTask(`${spanPrefix}.${name}`, execute);
  };

  const isStateRunning = (stateKey: string): boolean => slots.some((slot) => slot.job?.stateKey === stateKey);

  /** The tasks fairness allows next: each owner below its running cap, served longest ago first, gives its first task whose state is not running. */
  const findAllowedJobs = (): Job[] => {
    const owners = [...queues.keys()]
      .filter((owner) => (running.get(owner) ?? 0) < maxRunningPerOwner)
      .sort((a, b) => (lastStarted.get(a) ?? -1) - (lastStarted.get(b) ?? -1));
    const allowed: Job[] = [];
    for (const owner of owners) {
      const job = queues.get(owner)?.find((candidate) => candidate.stateKey === null || !isStateRunning(candidate.stateKey));
      if (job !== undefined) allowed.push(job);
    }
    return allowed;
  };

  /** A free slot for `job`: one that holds its state, else one holding no state another allowed task wants, else any (a live one first). */
  const pickSlot = (job: Job, free: readonly Slot[], allowed: readonly Job[]): Slot | undefined => {
    if (job.stateKey !== null) {
      const warm = free.find((slot) => slot.runner !== null && slot.states.includes(job.stateKey as string));
      if (warm !== undefined) return warm;
    }
    const wanted = new Set(allowed.filter((other) => other !== job && other.stateKey !== null).map((other) => other.stateKey));
    const isSpare = (slot: Slot): boolean => slot.runner === null || !slot.states.some((state) => wanted.has(state));
    return free.find((slot) => slot.runner !== null && isSpare(slot)) ?? free.find(isSpare) ?? free.find((slot) => slot.runner !== null) ?? free[0];
  };

  const dispatch = (): void => {
    if (isClosed) return;
    for (;;) {
      const free = slots.filter((slot) => slot.job === null);
      if (free.length === 0) return;
      const allowed = findAllowedJobs();
      const first = allowed[0];
      if (first === undefined) return;
      const warmPair = allowed
        .map((job) => ({ job, slot: free.find((slot) => job.stateKey !== null && slot.runner !== null && slot.states.includes(job.stateKey)) }))
        .find((pair) => pair.slot !== undefined);
      const job = warmPair?.job ?? first;
      const slot = warmPair?.slot ?? pickSlot(job, free, allowed);
      if (slot === undefined) return;
      start(slot, job);
    }
  };

  const takeFromQueue = (job: Job): void => {
    const queue = queues.get(job.owner) ?? [];
    queue.splice(queue.indexOf(job), 1);
    if (queue.length === 0) queues.delete(job.owner);
  };

  const forgetIdleOwners = (): void => {
    if (lastStarted.size <= MAX_KNOWN_IDLE_OWNERS) return;
    // The map keeps insertion order and every start re-inserts, so the first entries were served longest ago.
    for (const owner of lastStarted.keys()) {
      if (lastStarted.size <= MAX_KNOWN_IDLE_OWNERS) return;
      if (!queues.has(owner) && !running.has(owner)) lastStarted.delete(owner);
    }
  };

  const start = (slot: Slot, job: Job): void => {
    takeFromQueue(job);
    running.set(job.owner, (running.get(job.owner) ?? 0) + 1);
    lastStarted.delete(job.owner);
    lastStarted.set(job.owner, startCount++);
    forgetIdleOwners();
    if (slot.idleTimer !== null) clearTimeout(slot.idleTimer);
    slot.idleTimer = null;
    if (slot.runner?.isAlive() !== true) {
      slot.runner = startRunner();
      slot.states = [];
    }
    slot.job = job;
    const generation = ++slot.generation;
    const runner = slot.runner;
    job.record({
      "task.queue_ms": Math.round(performance.now() - job.queuedAt),
      "task.warm": job.stateKey !== null && slot.states.includes(job.stateKey),
    });
    slot.timeoutTimer = setTimeout(() => {
      if (slot.generation !== generation) return;
      release(slot, { dropRunner: true });
      job.settle("timeout", () => err("core.task_timeout"));
      dispatch();
    }, timeoutMs);
    const request: TaskRequestMessage = { id: nextRequestId++, name: job.name, args: job.args };
    void runner.run(request).then((answer) => {
      if (slot.generation !== generation) return;
      if (answer.kind === "exited") {
        release(slot, { dropRunner: true });
        job.settle("worker_exited", () => err("core.task_worker_exited"));
      } else {
        if (job.stateKey !== null) rememberState(slot, job.stateKey);
        release(slot, { dropRunner: false });
        if (answer.kind === "value") job.settle("ok", () => ok(answer.value));
        else job.fail(answer.error);
      }
      dispatch();
    });
  };

  const rememberState = (slot: Slot, stateKey: string): void => {
    slot.states = [...slot.states.filter((state) => state !== stateKey), stateKey].slice(-statesPerWorker);
  };

  const release = (slot: Slot, how: { readonly dropRunner: boolean }): void => {
    const job = slot.job;
    if (job !== null) {
      const count = (running.get(job.owner) ?? 1) - 1;
      if (count > 0) running.set(job.owner, count);
      else running.delete(job.owner);
    }
    slot.job = null;
    slot.generation++;
    if (slot.timeoutTimer !== null) clearTimeout(slot.timeoutTimer);
    slot.timeoutTimer = null;
    if (how.dropRunner) {
      slot.runner?.stop();
      slot.runner = null;
      slot.states = [];
      return;
    }
    if (slot.runner?.isWorker === true) {
      slot.idleTimer = setTimeout(() => {
        slot.idleTimer = null;
        if (slot.job !== null) return;
        slot.runner?.stop();
        slot.runner = null;
        slot.states = [];
      }, idleMs);
      slot.idleTimer.unref();
    }
  };

  return {
    run: (owner, name, ...args) => enqueue(owner, null, name, args) as never,
    runForState: (owner, stateKey, name, ...args) => enqueue(owner, stateKey, name, args) as never,
    close: async () => {
      isClosed = true;
      for (const queue of queues.values()) {
        for (const job of queue) job.settle("pool_closed", () => err("core.task_pool_closed"));
      }
      queues.clear();
      for (const slot of slots) {
        const job = slot.job;
        if (slot.idleTimer !== null) clearTimeout(slot.idleTimer);
        slot.idleTimer = null;
        release(slot, { dropRunner: true });
        job?.settle("pool_closed", () => err("core.task_pool_closed"));
      }
      // Stopping is asynchronous for a worker; give its exit a turn so a caller that awaits close() sees no thread.
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

function requirePositiveInteger(name: string, value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`createTaskPool: ${name} must be a positive whole number, got ${String(value)}`);
  return value;
}

function createInProcessStarter(tasks: TaskRegistry): () => Runner {
  return () => ({
    isWorker: false,
    isAlive: () => true,
    run: async (request) => {
      const task: TaskFunction | undefined = Object.hasOwn(tasks, request.name) ? tasks[request.name] : undefined;
      // A tick first, as a worker message would take, so the caller's code after the call runs before the task.
      await Promise.resolve();
      try {
        if (task === undefined) throw new TypeError(`createTaskPool: no task named ${JSON.stringify(request.name)}`);
        // The pool's types tie the arguments to the task's parameters; the request carries them untyped.
        const value: unknown = await (task as (...args: readonly unknown[]) => unknown)(...request.args);
        return { kind: "value", value };
      } catch (error) {
        return { kind: "thrown", error };
      }
    },
    stop: () => undefined,
  });
}

function createWorkerStarter(workerScript: string | URL): () => Runner {
  return () => {
    const worker = new Worker(workerScript);
    worker.unref();
    let pending: ((answer: RunAnswer) => void) | null = null;
    let pendingName = "";
    let hasExited = false;
    worker.on("message", (response: TaskResponseMessage) => {
      const settle = pending;
      pending = null;
      worker.unref();
      settle?.(response.ok ? { kind: "value", value: response.value } : { kind: "thrown", error: new TaskError(pendingName, response.thrown) });
    });
    // An uncaught error in the worker ends it; the exit below answers the waiting task.
    worker.on("error", () => undefined);
    worker.on("exit", () => {
      hasExited = true;
      const settle = pending;
      pending = null;
      settle?.({ kind: "exited" });
    });
    return {
      isWorker: true,
      isAlive: () => !hasExited,
      run: (request) =>
        new Promise<RunAnswer>((resolve) => {
          if (hasExited) {
            resolve({ kind: "exited" });
            return;
          }
          pending = resolve;
          pendingName = request.name;
          // A running task keeps the process alive; an idle worker does not.
          worker.ref();
          worker.postMessage(request);
        }),
      stop: () => {
        pending = null;
        void worker.terminate();
      },
    };
  };
}
