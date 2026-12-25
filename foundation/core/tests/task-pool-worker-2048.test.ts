// The task pool with real worker threads: the answer crosses the thread boundary, a synchronous task past its timeout
// is stopped by terminating its worker, an idle worker is stopped, a thrown error and a dying worker are reported.
import { afterEach, describe, expect, it } from "vitest";
import { createTaskPool, TaskError, type TaskPool } from "@softure-ai/core/tasks";

type Tasks = {
  threadId: () => number;
  double: (value: number) => number;
  build: () => number;
  spin: () => never;
  fail: () => never;
  exit: () => never;
  exitSoon: () => string;
};

const WORKER_SCRIPT = new URL("./fixtures/task-worker.mjs", import.meta.url);
const pools: TaskPool<Tasks>[] = [];

function createPool(options: { workers?: number; timeoutMs?: number; idleMs?: number } = {}): TaskPool<Tasks> {
  const pool = createTaskPool<Tasks>({
    workerScript: WORKER_SCRIPT,
    workers: options.workers ?? 1,
    timeoutMs: options.timeoutMs ?? 10_000,
    idleMs: options.idleMs ?? 10_000,
  });
  pools.push(pool);
  return pool;
}

afterEach(async () => {
  await Promise.all(pools.splice(0).map((pool) => pool.close()));
});

describe("createTaskPool with worker threads", () => {
  it("runs a task in a worker thread and answers its value", async () => {
    const pool = createPool();
    await expect(pool.run("owner-a", "double", 21)).resolves.toEqual({ ok: true, value: 42 });
    const thread = await pool.run("owner-a", "threadId");
    expect(thread.ok && thread.value).not.toBe(0);
  });

  it("keeps the worker between tasks, so the state it built is still there", async () => {
    const pool = createPool();
    await expect(pool.runForState("owner-a", "state-1", "build")).resolves.toEqual({ ok: true, value: 1 });
    await expect(pool.runForState("owner-a", "state-1", "build")).resolves.toEqual({ ok: true, value: 2 });
  });

  it("terminates a worker past its timeout and runs the next task on a new one", async () => {
    const pool = createPool({ timeoutMs: 300 });
    const before = await pool.run("owner-a", "threadId");
    await expect(pool.run("owner-a", "spin")).resolves.toEqual({ ok: false, error: "core.task_timeout" });
    const after = await pool.run("owner-a", "threadId");
    expect(before.ok && after.ok).toBe(true);
    expect(after).not.toEqual(before);
    // The replaced worker starts from nothing.
    await expect(pool.run("owner-a", "build")).resolves.toEqual({ ok: true, value: 1 });
  });

  it("stops an idle worker and starts a fresh one for the next task", async () => {
    const pool = createPool({ idleMs: 50 });
    const before = await pool.run("owner-a", "threadId");
    await new Promise((resolve) => setTimeout(resolve, 300));
    const after = await pool.run("owner-a", "threadId");
    expect(after.ok).toBe(true);
    expect(after).not.toEqual(before);
  });

  it("rejects with a TaskError naming the task and what it threw, and keeps the worker", async () => {
    const pool = createPool();
    await pool.run("owner-a", "build");
    const failure = pool.run("owner-a", "fail");
    await expect(failure).rejects.toThrow(new TaskError("fail", { name: "RangeError", message: "bad input", stack: undefined }));
    await expect(failure).rejects.toMatchObject({ task: "fail", errorName: "RangeError" });
    await expect(pool.run("owner-a", "build")).resolves.toEqual({ ok: true, value: 2 });
  });

  it("reports a worker that died during a task and replaces it", async () => {
    const pool = createPool();
    await expect(pool.run("owner-a", "exit")).resolves.toEqual({ ok: false, error: "core.task_worker_exited" });
    await expect(pool.run("owner-a", "double", 2)).resolves.toEqual({ ok: true, value: 4 });
  });

  it("starts a new worker when the idle one died between tasks", async () => {
    const pool = createPool();
    await expect(pool.run("owner-a", "exitSoon")).resolves.toEqual({ ok: true, value: "bye" });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(pool.run("owner-a", "double", 4)).resolves.toEqual({ ok: true, value: 8 });
  });

  it("answers the request thread while a long task runs", async () => {
    const pool = createPool({ timeoutMs: 400 });
    const spinning = pool.run("owner-a", "spin");
    const started = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(performance.now() - started).toBeLessThan(200);
    await expect(spinning).resolves.toEqual({ ok: false, error: "core.task_timeout" });
  });
});
