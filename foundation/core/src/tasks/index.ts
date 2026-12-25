// Node-only entry `@softure-ai/core/tasks`: a worker-thread pool for CPU-heavy tasks (issue #2048).
export type { TaskFunction, TaskRegistry } from "./protocol.js";
export { serveTasks } from "./serve-tasks.js";
export {
  createTaskPool,
  TaskError,
  type TaskOutcome,
  type TaskPool,
  type TaskPoolFailureCode,
  type TaskPoolOptions,
  type TaskPoolResult,
  type TaskSpanAttributes,
  type TraceTask,
} from "./task-pool.js";
export { readTaskPoolSettings, TASK_POOL_SETTING_NAMES, type TaskPoolSettings } from "./task-settings.js";
