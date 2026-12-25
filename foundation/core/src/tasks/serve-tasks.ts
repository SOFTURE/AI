// The worker side of a task pool. It imports nothing at run time but `node:worker_threads`, so a worker script runs
// it from source or from a bundle alike.
import { parentPort } from "node:worker_threads";
import type { TaskRegistry, TaskRequestMessage, TaskResponseMessage, TaskThrown } from "./protocol.js";

/**
 * Serves `tasks` to the pool that started this worker: each request runs one task by name and answers its value or
 * what it threw. The pool sends one task at a time. Throws an `Error` when called outside a worker thread.
 */
export function serveTasks(tasks: TaskRegistry): void {
  const port = parentPort;
  if (port === null) throw new Error("serveTasks: not running in a worker thread (no parentPort)");
  port.on("message", (message: TaskRequestMessage) => {
    void answerTask(tasks, message).then((response) => {
      port.postMessage(response);
    });
  });
}

/** Runs one requested task and builds the answer; never rejects. Exported for the pool's in-process tests only. */
export async function answerTask(tasks: TaskRegistry, message: TaskRequestMessage): Promise<TaskResponseMessage> {
  try {
    const task = Object.hasOwn(tasks, message.name) ? tasks[message.name] : undefined;
    if (task === undefined) throw new TypeError(`serveTasks: no task named ${JSON.stringify(message.name)}`);
    // The pool's types tie the arguments to the task's parameters; the message carries them untyped.
    const value: unknown = await (task as (...args: readonly unknown[]) => unknown)(...message.args);
    return { id: message.id, ok: true, value };
  } catch (error) {
    return { id: message.id, ok: false, thrown: describeThrown(error) };
  }
}

function describeThrown(error: unknown): TaskThrown {
  if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack };
  return { name: "NonError", message: String(error), stack: undefined };
}
