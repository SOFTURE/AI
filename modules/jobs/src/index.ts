// Public API of @softure-ai/jobs: the module factory for softure.config.ts, the handler helpers and the types.
// Database work is in `@softure-ai/jobs/server`, the worker in `@softure-ai/jobs/worker`, the in-process runner for
// tests in `@softure-ai/jobs/testing`, the admin page and its actions in `/next`, its panel in `/ui`.
import { defineModule, resolveMigrationsDir } from "@softure-ai/core";
import { jobsMessages } from "./messages/index.js";
import { jobsOptionsSchema } from "./options.js";
import { checkJobsTable } from "./server/health.js";

export const MODULE_ID = "jobs";

/**
 * Enables background jobs in `softure.config.ts`: `jobs({ queues: { "ai.reply": { maxAttempts: 5 } } })`. Jobs run
 * in a worker process (`runJobWorkerProcess` from `@softure-ai/jobs/worker`).
 */
export const jobs = defineModule({
  manifest: {
    id: MODULE_ID,
    version: "0.1.25",
    runtimes: ["node", "workers"],
    dependsOn: {},
    dbSchema: "jobs",
    tables: ["derived_results", "jobs", "queue_state", "rate_claims", "rate_gates", "result_readers", "runs", "schedules", "sync_cursors", "sync_items", "worker_heartbeats"],
    derivedTables: ["derived_results", "result_readers"],
    env: [],
    switches: [],
    routes: { panel: "/admin/jobs" },
    mount: [{ kind: "page", path: "app/admin/jobs/page.tsx", export: "JobsPage" }],
    privacy: { exports: false, deletes: false },
  },
  messages: jobsMessages,
  options: jobsOptionsSchema,
  migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") },
  health: checkJobsTable,
});

export {
  JOB_RUN_OUTCOMES,
  JOB_STATUS_ROUTE_ERRORS,
  JOBS_CHANGE_ROUTE_ERRORS,
  JOB_STATUSES,
  type Job,
  type JobAttemptEvent,
  type JobAttemptOutcome,
  type JobFailedEvent,
  type JobFailure,
  type JobOutcome,
  type JobRun,
  type JobRunOutcome,
  type JobsChange,
  type JobsChangeRouteErrorCode,
  type JobsErrorCode,
  type JobsFormErrorCode,
  type JobsFormState,
  type JobStatus,
  type JobStatusRouteErrorCode,
  type OwnJob,
  type OwnJobStatus,
  type QueuePause,
  type QueuePausedEvent,
  type QueuePauseSource,
  type ScheduleHealth,
  type ScheduleStateChangedEvent,
} from "./contract.js";
export { getJobsErrorMessage, jobsMessages, type JobsMessages } from "./messages/index.js";
export {
  JOB_QUEUE_SHUTDOWN_MODES,
  JOBS_RUN_LOG_LEVELS,
  jobsOptionsSchema,
  type DayOfMonth,
  type JobQueueBreaker,
  type JobPoolOptions,
  type JobQueueOptions,
  type JobQueueRateLimit,
  type JobQueueShutdownMode,
  type JobScheduleOptions,
  type JobsPanelGuard,
  type JobsRunLogLevel,
  type JobSchedulesInput,
  type JobsOptions,
  type JobsOptionsInput,
  type LocalTimeScheduleOptions,
  type ManualScheduleOptions,
  type JobsHookContext,
  type OnJobAttemptHook,
  type OnJobFailedHook,
  type OnQueuePausedHook,
  type OnScheduleStateChangedHook,
  type PeriodScheduleOptions,
} from "./options.js";
export { defineJobHandler, failJob, pauseQueueLater, retryJobLater, type FailJobOptions, type JobHandler, type JobHandlerContext, type JobHandlers } from "./handlers.js";
export { isJobCancelled, JOB_CANCELLED_CODE, JobCancelledError, jobProgressSchema, type JobProgress } from "./progress.js";
export { JOB_STEP_OUTCOMES, jobRunSummarySchema, type JobRunSummary, type JobStepOutcome } from "./summary.js";
export { jobs as jobsTable, runs as jobRunsTable, schedules as jobSchedulesTable, syncCursors as jobSyncCursorsTable, syncItems as jobSyncItemsTable } from "./schema.js";
export {
  failSyncItem,
  skipSyncItem,
  SYNC_ITEM_STATUSES,
  type SyncItem,
  type SyncItemCompletion,
  type SyncItemFailure,
  type SyncItemOutcome,
  type SyncItemRunResult,
  type SyncItemStatus,
  waitSyncItem,
} from "./sync.js";
