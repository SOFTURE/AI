// The task pool's rules, in-process (the scheduler is the same in worker mode): fairness per owner, the queue cap,
// state affinity, one state never on two slots, timeout, close, a throwing task, tracing and the settings.
import { afterEach, describe, expect, it } from "vitest";
import { createTaskPool, readTaskPoolSettings, type TaskSpanAttributes, type TraceTask } from "@softure-ai/core/tasks";

interface Gate {
  readonly promise: Promise<string>;
  readonly open: (value?: string) => void;
}

/** Tasks the test finishes by hand: each call records its label and waits for its gate. */
function createControlledTasks() {
  const started: string[] = [];
  const gates = new Map<string, Gate>();
  const gate = (label: string): Gate => {
    const existing = gates.get(label);
    if (existing !== undefined) return existing;
    let open: (value?: string) => void = () => undefined;
    const promise = new Promise<string>((resolve) => {
      open = (value) => resolve(value ?? label);
    });
    const created = { promise, open };
    gates.set(label, created);
    return created;
  };
  const tasks = {
    work: (label: string): Promise<string> => {
      started.push(label);
      return gate(label).promise;
    },
    double: (value: number): number => value * 2,
    fail: (): never => {
      throw new RangeError("bad input");
    },
    hang: (): Promise<never> => new Promise<never>(() => undefined),
  };
  return { tasks, started, open: (label: string, value?: string) => gate(label).open(value) };
}

/** Lets queued microtasks and dispatches run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

const pools: { close(): Promise<void> }[] = [];

function track<T extends { close(): Promise<void> }>(pool: T): T {
  pools.push(pool);
  return pool;
}

afterEach(async () => {
  await Promise.all(pools.splice(0).map((pool) => pool.close()));
});

function createPool(workers: number, extra: { maxQueuedPerOwner?: number; timeoutMs?: number; traceTask?: TraceTask } = {}) {
  const controlled = createControlledTasks();
  const pool = createTaskPool({ workerScript: null, tasks: controlled.tasks, workers, timeoutMs: extra.timeoutMs ?? 10_000, idleMs: 10_000, ...extra });
  track(pool);
  return { pool, ...controlled };
}

describe("createTaskPool in-process", () => {
  it("answers a task's value as ok", async () => {
    const { pool } = createPool(2);
    await expect(pool.run("owner-a", "double", 21)).resolves.toEqual({ ok: true, value: 42 });
  });

  it("refuses an owner's eleventh waiting task and computes nothing for it", async () => {
    const { pool, started } = createPool(1);
    const first = pool.run("owner-a", "work", "a0");
    await settle();
    const waiting = Array.from({ length: 10 }, (_, i) => pool.run("owner-a", "work", `a${String(i + 1)}`));
    await settle();
    await expect(pool.run("owner-a", "work", "a11")).resolves.toEqual({ ok: false, error: "core.task_queue_full" });
    expect(started).toEqual(["a0"]);
    // Another owner is not refused for owner-a's queue.
    const other = pool.run("owner-b", "double", 1);
    await pool.close();
    await expect(first).resolves.toEqual({ ok: false, error: "core.task_pool_closed" });
    await expect(Promise.all(waiting)).resolves.toEqual(Array.from({ length: 10 }, () => ({ ok: false, error: "core.task_pool_closed" })));
    await expect(other).resolves.toEqual({ ok: false, error: "core.task_pool_closed" });
  });

  it("runs owner B's first task before owner A's third", async () => {
    const { pool, started, open } = createPool(1);
    const a = ["a1", "a2", "a3"].map((label) => pool.run("owner-a", "work", label));
    await settle();
    const b = pool.run("owner-b", "work", "b1");
    await settle();
    expect(started).toEqual(["a1"]);
    open("a1");
    await settle();
    // owner-b was never served, so it goes before owner-a's next task.
    expect(started).toEqual(["a1", "b1"]);
    open("b1");
    await settle();
    expect(started).toEqual(["a1", "b1", "a2"]);
    open("a2");
    open("a3");
    await expect(Promise.all([...a, b])).resolves.toEqual([
      { ok: true, value: "a1" },
      { ok: true, value: "a2" },
      { ok: true, value: "a3" },
      { ok: true, value: "b1" },
    ]);
  });

  it("keeps one worker out of a single owner's reach", async () => {
    const { pool, started, open } = createPool(3);
    void pool.run("owner-a", "work", "a1");
    void pool.run("owner-a", "work", "a2");
    void pool.run("owner-a", "work", "a3");
    await settle();
    expect(started).toEqual(["a1", "a2"]);
    void pool.run("owner-b", "work", "b1");
    await settle();
    expect(started).toEqual(["a1", "a2", "b1"]);
    open("a1");
    await settle();
    expect(started).toEqual(["a1", "a2", "b1", "a3"]);
  });

  it("lets a single-slot pool still serve one owner", async () => {
    const { pool } = createPool(1);
    await expect(Promise.all([pool.run("owner-a", "double", 1), pool.run("owner-a", "double", 2)])).resolves.toEqual([
      { ok: true, value: 2 },
      { ok: true, value: 4 },
    ]);
  });

  it("never runs one state on two slots at once, and lets other owners pass meanwhile", async () => {
    const { pool, started, open } = createPool(3);
    const first = pool.runForState("owner-a", "state-1", "work", "s1-a");
    await settle();
    const second = pool.runForState("owner-b", "state-1", "work", "s1-b");
    const other = pool.runForState("owner-c", "state-2", "work", "s2-c");
    await settle();
    expect(started).toEqual(["s1-a", "s2-c"]);
    open("s1-a");
    await settle();
    expect(started).toEqual(["s1-a", "s2-c", "s1-b"]);
    open("s1-b");
    open("s2-c");
    await expect(Promise.all([first, second, other])).resolves.toEqual([
      { ok: true, value: "s1-a" },
      { ok: true, value: "s1-b" },
      { ok: true, value: "s2-c" },
    ]);
  });

  it("gives a task to the free slot that served its state, and reports it warm", async () => {
    const records: TaskSpanAttributes[][] = [];
    const traceTask: TraceTask = async (_name, run) => {
      const attributes: TaskSpanAttributes[] = [];
      records.push(attributes);
      return run((a) => attributes.push(a));
    };
    const { pool, open } = createPool(2, { traceTask });
    // Slot 1 builds state-1, slot 2 builds state-2.
    const one = pool.runForState("owner-a", "state-1", "work", "one");
    const two = pool.runForState("owner-b", "state-2", "work", "two");
    await settle();
    open("one");
    open("two");
    await Promise.all([one, two]);
    // Both slots are free; the state-2 task must go to the slot that holds state-2, and the next to the other.
    const again2 = pool.runForState("owner-c", "state-2", "double", 1);
    const again1 = pool.runForState("owner-d", "state-1", "double", 2);
    await Promise.all([again2, again1]);
    const warm = records.map((attributes) => attributes.find((a) => a["task.warm"] !== undefined)?.["task.warm"]);
    expect(warm).toEqual([false, false, true, true]);
  });

  it("among allowed tasks, prefers one whose state a free slot holds", async () => {
    const { pool, started, open } = createPool(1);
    void pool.runForState("owner-a", "state-1", "work", "warm-up");
    await settle();
    void pool.runForState("owner-b", "state-2", "work", "b-cold");
    void pool.runForState("owner-c", "state-1", "work", "c-warm");
    await settle();
    open("warm-up");
    await settle();
    expect(started).toEqual(["warm-up", "c-warm"]);
  });

  it("fails a task past its timeout and frees its slot", async () => {
    const { pool } = createPool(1, { timeoutMs: 30 });
    await expect(pool.run("owner-a", "hang")).resolves.toEqual({ ok: false, error: "core.task_timeout" });
    await expect(pool.run("owner-a", "double", 5)).resolves.toEqual({ ok: true, value: 10 });
  });

  it("rejects with the task's own error when it throws", async () => {
    const { pool } = createPool(1);
    await expect(pool.run("owner-a", "fail")).rejects.toThrow(new RangeError("bad input"));
    await expect(pool.run("owner-a", "double", 3)).resolves.toEqual({ ok: true, value: 6 });
  });

  it("refuses work after close", async () => {
    const { pool } = createPool(1);
    await pool.close();
    await expect(pool.run("owner-a", "double", 1)).resolves.toEqual({ ok: false, error: "core.task_pool_closed" });
  });

  it("names the span after the task and records queue time, warmth and outcome, never the owner", async () => {
    const calls: { name: string; attributes: TaskSpanAttributes[] }[] = [];
    const traceTask: TraceTask = async (name, run) => {
      const call = { name, attributes: [] as TaskSpanAttributes[] };
      calls.push(call);
      return run((a) => call.attributes.push(a));
    };
    const { pool } = createPool(1, { traceTask, maxQueuedPerOwner: 1, timeoutMs: 30 });
    await pool.run("owner-a", "double", 1);
    await pool.run("owner-a", "hang");
    expect(calls.map((call) => call.name)).toEqual(["task.double", "task.hang"]);
    const [started, ended] = calls[0]?.attributes ?? [];
    expect(started?.["task.warm"]).toBe(false);
    expect(started?.["task.queue_ms"]).toBeGreaterThanOrEqual(0);
    expect(ended).toEqual({ "task.outcome": "ok" });
    expect(calls[1]?.attributes.at(-1)).toEqual({ "task.outcome": "timeout" });
    expect(JSON.stringify(calls)).not.toContain("owner-a");
  });

  it("uses spanPrefix for the span name", async () => {
    const names: string[] = [];
    const traceTask: TraceTask = (name, run) => {
      names.push(name);
      return run(() => undefined);
    };
    const pool = track(
      createTaskPool({ workerScript: null, tasks: { add: (a: number, b: number) => a + b }, workers: 1, timeoutMs: 1_000, idleMs: 1_000, spanPrefix: "engine", traceTask }),
    );
    await expect(pool.run("owner-a", "add", 2, 3)).resolves.toEqual({ ok: true, value: 5 });
    expect(names).toEqual(["engine.add"]);
  });

  it.each([
    ["workers", { workers: 0 }],
    ["timeoutMs", { timeoutMs: 1.5 }],
    ["idleMs", { idleMs: -1 }],
    ["maxQueuedPerOwner", { maxQueuedPerOwner: 0 }],
    ["statesPerWorker", { statesPerWorker: Number.NaN }],
  ])("throws a RangeError for an invalid %s", (name, override) => {
    expect(() => createTaskPool({ workerScript: null, tasks: {}, workers: 1, timeoutMs: 1_000, idleMs: 1_000, ...override })).toThrow(
      new RangeError(`createTaskPool: ${name} must be a positive whole number, got ${String(Object.values(override)[0])}`),
    );
  });
});

describe("readTaskPoolSettings", () => {
  it("reads every setting under the prefix", () => {
    const env = { APP_WORKERS: "3", APP_TIMEOUT_MS: "45000", APP_IDLE_MS: "120000", APP_MAX_QUEUED_PER_OWNER: "5" };
    expect(readTaskPoolSettings(env, "APP_")).toEqual({ workers: 3, timeoutMs: 45_000, idleMs: 120_000, maxQueuedPerOwner: 5 });
  });

  it("clamps out-of-range values", () => {
    const env = { TASK_POOL_WORKERS: "16", TASK_POOL_TIMEOUT_MS: "10", TASK_POOL_IDLE_MS: "99999999", TASK_POOL_MAX_QUEUED_PER_OWNER: "0" };
    expect(readTaskPoolSettings(env)).toEqual({ workers: 4, timeoutMs: 1_000, idleMs: 3_600_000, maxQueuedPerOwner: 1 });
  });

  it("takes the defaults for missing or malformed values", () => {
    const settings = readTaskPoolSettings({ TASK_POOL_TIMEOUT_MS: "1.5e4", TASK_POOL_IDLE_MS: "soon", TASK_POOL_MAX_QUEUED_PER_OWNER: "" });
    expect(settings).toMatchObject({ timeoutMs: 60_000, idleMs: 60_000, maxQueuedPerOwner: 10 });
    expect(settings.workers).toBeGreaterThanOrEqual(1);
    expect(settings.workers).toBeLessThanOrEqual(4);
  });
});
