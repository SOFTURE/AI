// A worker script for the task pool tests: serves a few tasks from the package source (Node strips its types).
import { threadId } from "node:worker_threads";
// @ts-expect-error -- Node loads the TypeScript source itself (type stripping); the checker wants a .js path here.
import { serveTasks } from "../../src/tasks/serve-tasks.ts";

let built = 0;

serveTasks({
  threadId: () => threadId,
  double: (/** @type {number} */ value) => value * 2,
  build: () => {
    built += 1;
    return built;
  },
  spin: () => {
    // A synchronous computation that never yields: only terminating the worker stops it.
    for (;;);
  },
  fail: () => {
    throw new RangeError("bad input");
  },
  exit: () => process.exit(3),
  exitSoon: () => {
    // Answers, then the worker dies while it sits idle.
    setTimeout(() => process.exit(4), 20);
    return "bye";
  },
});
