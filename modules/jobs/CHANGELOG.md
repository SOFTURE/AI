# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/jobs`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## 0.1.29

- **An idle worker round is one statement:** the worker loop and the Workers tick first read, in one statement, which
  of their queues hold a pending job that is due or a running job whose lease ended, and claim only from those. A
  round used to send four statements per queue (and one more for a pool's order): 57 queues at the default
  `pollIntervalMs` were about 230 statements a second with nothing to do, now one. Claims, their order within a pool
  and every outcome are unchanged. When that read fails, the round claims nothing and logs `could not claim jobs`
  once, without a `queue` field (it used to log once per queue, or `could not order the queues of a pool`).
- **`waitForJob(ctx, jobId, { timeoutMs, intervalMs?, maxIntervalMs?, signal? })`** from `/server`: for a caller that
  enqueues a job and answers with its result in the same request. It reads the job until it ended (`ended`), is not
  there (`gone`) or the time is up (`timeout`), with a step that starts at 50 ms and grows to 250 ms.
- **`waitMs` on `onJobAttempt` and on the `job run succeeded` line:** how long the job waited for a worker, from when
  it was due to the attempt's claim, beside `durationMs`.
  - Migrate: nothing. An app whose users wait for a job in their request can now lower `pollIntervalMs` (100 to 250)
    and replace its own polling loop with `waitForJob`; a test that compares a whole `onJobAttempt` event or success
    line adds `waitMs`.

## 0.1.28

- **A follow-up instead of joining a running job (`whileRunning: "follow-up"`):** `enqueueJob` with a `dedupKey` and
  `whileRunning: "follow-up"` no longer returns a running job that holds the key: it queues one job behind it under
  `next:<dedupKey>` (hashed when it would not fit), which later calls join, so a "process what I just wrote" enqueue
  is not lost when the running job already read its input. A pending job is still joined; while the key and its
  follow-up both run, the job is written without a key. The default (`"join"`) keeps today's behaviour; `enqueueJobs`
  refuses the option.
  - Migrate: nothing. Pass the option where an enqueue follows a write the running job may not have seen.

## 0.1.27

- **Many jobs queued in one statement (`enqueueJobs`, #2100):** `enqueueJobs(ctx, inputs)` from `/server` takes up to
  `MAX_ENQUEUE_BATCH` (500) entries shaped like `enqueueJob`'s input and answers, in input order, what one
  `enqueueJob` call per entry would answer, storing the same rows. One `INSERT ... VALUES` per batch, plus one read of
  the live jobs when some dedup keys are taken; entries with the same queue and dedup key resolve to one job; every
  entry is checked before anything is written. Runs on the given handle, so it joins the caller's transaction.

## 0.1.26

- **Backups leave out the derived result rows by themselves** (#2053): the manifest declares
  `derivedTables: ["derived_results", "result_readers"]`, so `softure migrate` (`@softure-ai/db`) marks the two tables
  and the backups of `@softure-ai/deploy` and `@softure-ai/backup` leave their rows out. The deploy.json
  `excludeTableData` line for them is no longer needed. Needs `@softure-ai/core` 0.2.14 (`derivedTables`).

## 0.1.25

- **Derived results that survive restarts (`@softure-ai/jobs/results`, #2047):** `createDerivedResultStore({ db,
  build, onMiss? })` is a database-backed second level for core's keyed result cache (`createStateCache`,
  `setStateCacheStore`): one row per part of one state in `jobs.derived_results`, addressed by owner, build fingerprint
  and state key, values `v8.serialize`d and deflated. It never fails or delays a request (a failed read is a miss,
  writes run after the caller returned, failures are `warn` lines; `flush()` waits for them). The refresh pattern:
  `enqueueResultRefresh` on a miss (one live job per owner), `markResultReader` and `listRecentResultOwners` for the
  owners read lately, `warmRecentResultOwners` for a nightly schedule and the start, `pruneDerivedResults` and
  `deleteDerivedResults`. `DERIVED_RESULT_TABLES` names the tables to leave out of backups.
  - Migrate: run the migrations (`0013_create_derived_results.sql` adds two tables to the `jobs` schema). Nothing else
    changes for an app that does not use `/results`.

## 0.1.24

- **Dedup keys made of a list fit (`buildDedupKey`):** `buildDedupKey(prefix, parts)` from `/server` answers
  `<prefix>:<parts joined by ":">` while it fits in 200 characters and `<prefix>:<sha256 of the parts as JSON>` once it
  would not, so a key made of many ids no longer throws in `enqueueJob`. `hashDedupValue(value)` is the sha256 of a JSON
  value for one part; `{ maxLength }` keeps a key shorter for a caller that adds its own prefix (an MCP operation's
  owner prefix); `MAX_DEDUP_KEY_LENGTH` (200) is exported. `enqueueJob` still refuses a raw key over 200
  characters.
  - Migrate: nothing. A key built from parts that already fit keeps its value.

## 0.1.23

- A rejected action (the network drops mid-submit, a stale action after a deploy) no longer crashes `JobsPanel` to
  the error boundary: Run now, Retry, Cancel and Retry item show the generic error under their row and report the
  cause with `console.error`. Needs `@softure-ai/ui` 0.3.14 (`useGuardedActionState`). Migrate: update
  `@softure-ai/ui` to `^0.3.14`.

## 0.1.22

- **A gap and a cap together, per rate key (#1814):** a queue's `rateLimit` takes `minGapMs` (with `jitterMs`),
  `max` with `perSeconds`, or both in one object; `perKey: true` gives every rate key its own budget, and
  `enqueueJob({ rateKey })` (1 to 200 characters) sets a job's key. Jobs without a key share one budget; a busy or spent
  key never holds the others back. `Job.rateKey` carries it (null without one).
- **The cap is a rolling window:** at most `max` claims in any `perSeconds`, from a claim log (`jobs.rate_claims`),
  where it used to be a window that started with its first claim (up to `2 × max` across its edge).
- Migration 0012: `jobs.rate_key`, the tables `rate_gates` and `rate_claims`; the pacing columns of `queue_state`
  (`next_allowed_at`, `window_started_at`, `window_count`) are dropped.
  - Migrate: run the migration. The pacing state is not carried over, so right after it a paced queue may claim once
    more than its gap or cap would have allowed. Code that read `rateLimit` from `getJobsOptions` sees one object with
    optional `minGapMs`, `max`, `perSeconds` and `jitterMs` (default 0) and `perKey`, instead of one of two shapes.

## 0.1.21

- **The browser hooks carry no full zod:** `useJobStatus` and `useJobsChange` (`/react`) check their answers with
  `zod/mini` schemas of their own (`src/react/job-status-schema.ts`, the same rules as `jobProgressSchema`), so a client
  bundle of the hooks is 8.6 KB gzip instead of 94.7 KB (zod's classic API and its locales). A test over an esbuild
  browser bundle holds it: no classic zod, no locale, no server code of the module, under 12 KB gzip.
  - Migrate: nothing.

## 0.1.20

- **Queues can take turns in a shared pool:** `pools: { <name>: { concurrency } }` and the queue option `pool` make one
  worker process (and one tick) run at most the pool's `concurrency` jobs of all its queues together, besides each
  queue's own `concurrency`. When the pool has room, the queue with the oldest due pending job is claimed first. A queue
  that names a pool `pools` does not define is refused at startup. New export `JobPoolOptions`.
  - Migrate: nothing. Heavy queues that must not run side by side on a small host name one pool with `concurrency: 1`.

## 0.1.19

- **A held event loop no longer loses a long job:** a lease beat that runs after the lease end (synchronous work or a
  starved CPU held the worker's event loop) asks for the extension instead of aborting the handler; the claim fences
  it, so it is granted only while no other claim took the job (`warn: job lease extended after its worker was held;
  its handler goes on`, with `lateMs`). A failed extension is tried again after 1 s, doubling up to the beat, instead
  of a whole beat later. A hanging extension, or one that failed since the last grant, still aborts at the lease end.
- **Queue options `heartbeatSeconds` and `shutdown`:** `heartbeatSeconds` (at most half of `leaseSeconds`) sets the
  beat, so a long lease keeps a cancel seen soon; `shutdown: "release"` hands the queue's running jobs back at once on
  SIGTERM (attempt given back) instead of waiting `shutdownGraceMs`. New exports `JOB_QUEUE_SHUTDOWN_MODES`,
  `JobQueueShutdownMode`.
- **An abort is not an error:** a handler that throws after the worker took its job back (lost lease, shutdown) logs
  `warn: job handler stopped after the worker took its job back` instead of `error: job handler threw`.
  - Migrate: nothing. Long-running queues may set `leaseSeconds` to a few minutes with a short `heartbeatSeconds` and
    `shutdown: "release"`.

## 0.1.18

- **A screen re-reads only when its running work changed:** `getJobsChange(ctx)` from `@softure-ai/jobs/server`
  answers the queue's state in one query (`JobsChange { version, active }`: a version that moves on every change of a
  job's state, never on a lease renewal, and the count of running and due jobs), `createJobsChangeRoute({ isAllowed })`
  from `/next` serves it behind the app's session check, never cached, and `useJobsChange({ onChange })` from `/react`
  polls it while the tab is visible and calls back once per change, and once when the queue falls idle. A running
  screen that re-rendered in full every few seconds now re-reads only on a change ("A screen follows running work").
  New exports `JobsChange`, `JobsChangeRouteErrorCode`, `JOBS_CHANGE_ROUTE_ERRORS`.
  - Migrate: nothing.

## 0.1.17

- **Many jobs in one query:** `getJobs(ctx, ids)` from `@softure-ai/jobs/server` answers the jobs with these ids as a
  `Map` by id, in one query; an unknown or invalid id is left out and a repeated one is read once. A list page that
  shows a job per row (an app's reels list read two `getJob` per row, up to 100 queries a load) reads them at once.
  At most 500 ids (`MAX_GET_JOBS`); more throw a `RangeError`.
  - Migrate: nothing.

## 0.1.16

- **A schedule that runs only on demand:** `schedules.<queue>: { manual: true }` (with an optional `payload`) never
  runs on its own, not even when a worker starts; `runScheduleNow` and the panel's **Run now** run it by the same join
  and follow-up rules and dedup keys as any schedule. An app's e2e server keeps its "Scan now" button without a
  scheduled scan writing rows in the middle of a test. `getQueueStats` reports it with `everySeconds: null`, never
  late; its successes and failures are recorded (and reach `onScheduleStateChanged`) from its first run now on, and
  `lastEnqueuedAt` is when the latest run now was enqueued. The panel says "Runs only on demand" (message
  `queues.manual`). New type `ManualScheduleOptions`; `JobScheduleOptions` includes it.
  - Migrate: nothing. Code that reads `ScheduleState.everySeconds`, or passes a `JobScheduleOptions` to
    `getScheduleSlot` (now `Date | null` for it), handles `null` for an on-demand schedule. A schedule with neither
    `every` nor `at` is now refused with "set exactly one of every, at or manual".

## 0.1.15

- **Run now queues a follow-up run while a run is running:** `runScheduleNow` (and the panel's **Run now**) joined a
  running run of the schedule (`isDuplicate: true`), so input added after that run read its own waited a whole period.
  Now it joins only a pending run; while one is running it queues one follow-up run behind it (`isDuplicate: false`,
  dedup key `schedule.next`, new exports `SCHEDULE_FOLLOW_UP_DEDUP_KEY` and `SCHEDULE_DEDUP_KEYS`), which later calls
  join. A schedule has at most one running and one pending run; the schedule's own period joins either, as before.
  - Migrate: nothing. An app whose tests pressed "run now" again until its rows settled can press it once and drain
    the queue. Code that looks a schedule's runs up by `SCHEDULE_DEDUP_KEY` alone should use `SCHEDULE_DEDUP_KEYS`.

## 0.1.14

- **`runDueJobs` extends the lease of the job it runs:** it now runs each job like the worker does (heartbeats every
  third of `leaseSeconds`, new option `heartbeatMs`), and the handler's `signal` aborts when the lease is lost, runs
  out or an operator cancels. Before, a handler that outlasted its lease could be claimed and run again by the next
  cron run while the first was still going.
  - Migrate: nothing; a long handler should pass `signal` on to its own requests.
- **A handler stops when its lease runs out:** while the database refuses every heartbeat or does not answer it, the
  worker aborts the handler's `signal` once the lease it last extended has ended (checked on every heartbeat tick; a
  heartbeat still waiting for its answer is not sent again) (logged as `warn`,
  `job lease ran out while it could not be extended`), since another worker may claim the job from then on. Before,
  the handler ran on and the job could run twice at once.
  - Migrate: nothing.
- **`pauseQueueLater` never replaces an operator's timed pause:** before, a longer handler pause replaced an
  operator's pause that had an end, against the documented rule.
  - Migrate: nothing.
- **Hooks have a time limit:** `onJobAttempt`, `onJobFailed`, `onQueuePaused` and `onScheduleStateChanged` are awaited
  for at most `hookTimeoutMs` (new option, default 10 000 ms, 100 to 60 000). A call past it is logged
  (`the <hook> hook timed out`) and left behind, so a hanging alert channel no longer stops the worker from claiming,
  enqueueing schedules or touching its health file. Every hook gets a third argument `{ signal }` that aborts at the
  time limit (`JobsHookContext`).
  - Migrate: nothing; pass `signal` to the hook's own requests so they stop with it.
- **`last_error` holds codes only:** a returned error is stored when it is a dotted code of letters, digits, `_` and
  `-` (first 200 characters); anything else, such as an exception message with a dot in it, is stored as
  `jobs.handler_threw` (`jobs.sync_item_threw` for a sync item). Before, any text with a dot passed.
  - Migrate: nothing, unless a handler returns codes with other characters: use the code shape.
- **`useJobStatus` cuts off a request that hangs** after the larger of `maxIntervalMs` and 10 s: a poll reports
  `network` and backs off, instead of holding every later poll until the browser gives up, and `cancel()` answers
  `{ ok: false, error: "network" }` (also aborted when the hook unmounts or moves to another job).
  - Migrate: nothing.

## 0.1.13

- `getQueueStats` gives each queue `oldestRunningSince`: when its longest-running job was claimed, or null, so an app
  can export the age of a running job and alert when one hangs (a running job whose lease ended counts until the next
  claim takes it back). `updated_at` could not tell it, since every lease extension moves it.
- New column `jobs.jobs.claimed_at` (migration 11), set at every claim. A job last claimed before the migration has
  none, so its queue reports null until its next claim.

## 0.1.12

- `failJob(code, { expected: true })` (new `FailJobOptions`): a failure the app expects, such as input it refuses, is
  logged at the end of the run as `warn` "job run failed" with `expected: true` instead of `error`, so an alert on
  error logs counts only faults. The job is `failed` at once as before; `onJobFailed`, `onJobAttempt`, the run history
  and every metric are unchanged. `failJob(code)` without options keeps the `error` line.

## 0.1.11

- Jobs run on Cloudflare Workers (runtime-providers RP-4). `runJobsTick({ config, handlers, budgetMs })` in `/server`
  runs one bounded worker round: it enqueues due schedules, reports schedule health, claims and runs due jobs (each
  queue up to its concurrency, every job under its lease heartbeat) until nothing is due or the budget (default 45 s)
  ends, then waits for what it started. A job still running at the budget is logged as `warn` with its id and keeps its
  lease until it ends; if the platform stops the invocation, the lease expires and the next claim records
  `jobs.lease_expired`. Overlapping ticks never run a job or a schedule period twice. The new entry
  `@softure-ai/jobs/workers` exports `createScheduledHandler({ config, handlers, databaseUrl: (env) =>
  env.HYPERDRIVE.connectionString })`, the Worker's `scheduled` export for a Cron Trigger (`* * * * *`): it opens the
  request database (`withRequestDatabase`) and hands the tick to `waitUntil`; a tick that cannot run rejects, so the
  firing shows as failed.
- New table `jobs.worker_heartbeats` (migration 10): the tick's heartbeat (`checkJobsTickHealth(ctx, { workerName,
  maxAgeMs })`, default three minutes) and its hourly prune, taken with a conditional upsert so overlapping ticks prune
  once. The Node worker keeps its health file.
- The Node worker loop shares the round's steps with the tick; its behaviour is unchanged. The admin actions and the
  admin page reach the database through `@softure-ai/db/request` (db `^0.1.15`). The manifest lists `runtimes: ["node",
  "workers"]` and `.`, `./server`, `./workers`, `./next`, `./ui`, `./react` are declared Workers-safe; `./worker`
  (the Node process) and `./testing` stay Node-only.
  - Migrate: run `softure migrate` (adds `jobs.worker_heartbeats`). On Workers, export `scheduled` from the Worker
    and add a Cron Trigger (`"triggers": { "crons": ["* * * * *"] }` in `wrangler.jsonc`).

## 0.1.10

- `@softure-ai/jobs/next` builds in an app route that imports the admin actions (#1285): `PANEL_PAUSE_REASON` moved out
  of the `"use server"` module `actions.ts`, which Next.js lets export only async functions. The export of
  `@softure-ai/jobs/next` is unchanged.
  - Migrate: nothing.

## 0.1.9

- A per-attempt outcome hook (#1215). New option `onJobAttempt(event, ctx)` runs once per attempt the worker or
  `runDueJobs` recorded, after the write commits, with `JobAttemptEvent` `{ queue, jobId, origin, attempt, maxAttempts,
  outcome, code, durationMs, at }`: `outcome` is the worker's own classification (`succeeded`, `retried`, `failed`,
  `paused`, `cancelled`), `code` the failure's code. Codes and ids only. A throwing hook is logged and changes nothing.
  `recordJobHooks()` from `/testing` records it as `attempts`. New exports `JobAttemptEvent`, `JobAttemptOutcome`,
  `OnJobAttemptHook`, and `notifyJobAttempt` in `/server`.
  - Migrate: nothing to run. An app that wrapped every handler to count runs by outcome can drop the wrapper and set
    `onJobAttempt` (README §3, "Per-attempt metrics").

## 0.1.8

- Docs: the README's alert hooks point to `alertsFromJobs` of `@softure-ai/alerts`.

## 0.1.7

- A signed-in user follows their own job (#958). `enqueueJob({ ownerId })` stores the user on the job;
  `getOwnJob(ctx, { id, ownerId })` and `requestOwnJobCancel(ctx, { id, ownerId })` in `/server` answer only that
  owner (`jobs.not_found` for anyone else) with an `OwnJob`: status, progress, `resultRef`, `failureCode` (a code,
  never an error's text), cancel request and times, never the payload; `toOwnJobStatus` gives its JSON form
  (`OwnJobStatus`). A handler returns `ok({ resultRef })` to keep an identifier of its result on the succeeded job
  (an invalid one is dropped with a warning). `createJobStatusRoute({ getOwnerId, allowCancel?, getContext? })` in
  `/next` gives `GET` (status) and `DELETE` (cancel, off by default) for `app/api/jobs/[id]/route.ts`, `no-store`,
  codes only (`JOB_STATUS_ROUTE_ERRORS`). The new entry `@softure-ai/jobs/react` has `useJobStatus(id, { url?,
  intervalMs?, maxIntervalMs?, stopOn? })`: polling with backoff that stops when the job ends, pauses in a hidden tab
  and resumes on `online`. New option `retention.ownedDays` (default 1): an owned job stays readable that long after
  it ends, whatever its status retention. `Job` gains `ownerId` and `resultRef`.
  - Migrate: run `migrations/0009_add_owner_and_result_ref.sql` with the app's other migrations (adds
    `jobs.jobs.owner_id`, `result_ref` and the index `jobs_owner_idx`). An app that kept its own owner column, status
    route and polling hook for a waiting screen can drop them: enqueue with `ownerId`, mount the route, use the hook.
    Code that compares a whole `Job` or the parsed `retention` exactly adds the new fields.

- Queue pacing and a circuit breaker (#955). New queue options `rateLimit: { minGapMs, jitterMs? } | { max,
  perSeconds }`, enforced when jobs are claimed and shared by every worker through the new `jobs.queue_state` row of
  the queue, and `breaker: { failures, codes?, pauseSeconds, maxPauseSeconds? }`, which pauses the queue after
  `failures` counted failures in a row, doubles the pause when the first run after it fails again (up to
  `maxPauseSeconds`, default 16 × `pauseSeconds`) and resets after a success. A handler returns
  `pauseQueueLater(code, seconds)` to pause the queue at once and keep the job's attempt. An operator calls
  `pauseQueue(ctx, queue, { until?, reason })` / `resumeQueue(ctx, queue)` from `/server`, or uses **Pause** /
  **Resume** on the admin page. A paused or paced queue claims nothing, so its jobs keep their attempts. New hook
  `onQueuePaused({ queue, code, until, source, at })` for pauses by the breaker or a handler. `getQueueStats` adds
  `pause` and `consecutiveFailures`; `runDueJobs` counts a `pauseQueueLater` attempt as `retried`; `JobOutcome` and
  `Completion` gain a `paused` kind; `recordJobHooks()` records `pausedQueues`. New in `@softure-ai/jobs`: `pauseQueueLater`, `QueuePause`,
  `QueuePausedEvent`, `QueuePauseSource`, `JobQueueRateLimit`, `JobQueueBreaker`, `OnQueuePausedHook`; in `/server`:
  `pauseQueue`, `resumeQueue`, `getQueuePause`, `PauseQueueInput`, `PauseQueueResult`, `ResumeQueueResult`; in
  `/next`: `pauseQueueAction`, `resumeQueueAction`, `PANEL_PAUSE_REASON`; in `/ui`: optional `pauseQueue` /
  `resumeQueue` actions and `isPaused` on `JobsPanelQueue`. New code `jobs.unknown_queue`.
  - Migrate: run `migrations/0008_create_queue_state.sql` with the app's other migrations. A handler that slept or
    returned `retryJobLater` to keep a gap between calls drops that and sets `rateLimit` on its queue; one that kept
    its own "N refusals in a row" state returns an `Err` (or `pauseQueueLater` for a refusal it recognizes) and sets
    `breaker`. An app that composes `JobsPanel` itself passes `pauseQueueAction` and `resumeQueueAction` to get the
    buttons. An app with an exhaustive `switch` over `JobOutcome["kind"]` or `Completion["kind"]` adds `paused`. An app with its own full dictionary for another
    locale adds `queues.paused.{breaker,handler,operator}`, `queues.pausedUntilResumed`, `queues.failuresInRow`,
    `queues.pause`, `queues.pausing`, `queues.resume`, `queues.resuming` and `errors.unknown_queue`.

- A sync item failure that waits (#939): a `processSyncItem` callback returns `waitSyncItem(code)` (a `SyncItemFailure`
  with `retry: "wait"`) for a cause outside the item that only an operator clears, such as a connection that needs a
  reconnect (`connections.reconnect_required`, `connections.not_connected`). The callback's writes roll back, the item
  stays `pending` with its attempts unchanged and its `error_code` set, and the outcome is the new
  `{ kind: "waiting", error, item }`, so `maxAttempts` is never reached through such failures; an ordinary failure still
  counts. `listSyncItems` takes `errorCode`, so `{ status: "pending", errorCode }` lists the items waiting on a code.
  New in `@softure-ai/jobs`: `waitSyncItem`.
  - Migrate: an app that gives the attempt back itself with an `UPDATE` of `jobs.sync_items` after `processSyncItem`
    returns `waitSyncItem(code)` from the callback instead and drops the `UPDATE`. An app with an exhaustive `switch`
    over `SyncItemOutcome["kind"]` adds the `waiting` case.

- Progress from a running handler and cancelling a running job (#951). A handler calls
  `context.reportProgress({ step, done?, total?, code? })`: a code-only progress, checked like the run summary
  (`jobProgressSchema`, `JobProgress`), written at most once a second per job and fenced by the claim; `Job` gains
  `progress`, `progressAt` and `cancelRequestedAt`, returned by `getJob` and `listRecentJobs`. `requestJobCancel(ctx,
  id)` in `/server` cancels a pending job or asks a running one to stop: the worker sees the request on its heartbeat
  (or the handler's next progress write) and aborts `context.signal` with a `JobCancelledError` (`AbortError`, code
  `jobs.cancelled`; `isJobCancelled(signal)`); the job ends `cancelled`, not retried, without `onJobFailed`, with a run
  of the new outcome `cancelled` and, with `logRuns: "all"`, an `info` line `job run cancelled`. `cancelJob` keeps
  its meaning. New in `@softure-ai/jobs`: `JobProgress`,
  `jobProgressSchema`, `JobCancelledError`, `isJobCancelled`, `JOB_CANCELLED_CODE`; in `/server`: `requestJobCancel`,
  `heartbeatJob`, `JobHeartbeat`. `JOB_RUN_OUTCOMES`, `JobOutcome` and `Completion` gain `cancelled`;
  `RunDueJobsReport` gains an optional `cancelled`, present only when an attempt was cancelled. The admin page lists running jobs with their progress, and its Cancel (`cancelJobAction`) now uses
  `requestJobCancel`.
  - Migrate: run `migrations/0007_add_progress_and_cancel.sql` with the app's other migrations (adds
    `jobs.jobs.progress`, `progress_at`, `cancel_requested_at`, and the run outcome `cancelled`). A test that builds a
    `JobHandlerContext` by hand adds `reportProgress: async () => {}`; code that switches over `JobOutcome`, `JobRunOutcome` or `Completion` handles
    `cancelled`. An app with its own full dictionary for another locale adds `jobs.progressStep`, `progressCount`,
    `progressDone`, `progressCode`, `progressAt`, `cancelRequested`, `runs.outcome.cancelled` and `errors.cancelled`
    (see `messages/en.ts`).
- Run-end log lines (#934): every recorded attempt now leaves one line in the worker's logger, codes and ids only:
  `info("job run succeeded", { queue, jobId, attempt, origin, durationMs, code?, items? })`,
  `warn("job run failed; retrying", { queue, jobId, attempt, code, runAt })` and
  `error("job run failed", { queue, jobId, attempt, code })`, the last also for a job failed by an expired lease
  (`jobs.lease_expired`). Before, a handler that returned an error was retried or failed without any line, and a
  success left none. New option `logRuns: "all" | "failures" | "none"` (default `"all"`); new exports
  `JOBS_RUN_LOG_LEVELS` and `JobsRunLogLevel`.
  - Migrate: nothing to change. An app that logged the outcome itself from `onJobFailed` may drop that line; an app
    with very frequent queues that does not want a line per success sets `jobs({ logRuns: "failures" })`.
- A short database outage is logged below warning (#933): a failure caused by an unavailable database (SQLSTATE 57P01
  to 57P03 or class 08, a refused, reset or closed connection) in any database call of the worker (claims, schedule
  enqueue and check, prunes, lease extension, outcome recording, release on stop) is logged as `info` with `outageMs`
  for the first `databaseOutageToleranceMs` of the outage (new option of `runJobWorker` and `runJobWorkerProcess`,
  default 60 000; `0` keeps every line `error`), as `error` after that; the first call that succeeds again logs
  `info: database reachable again`. A round stops claiming at the first such failure instead of trying every queue.
  Other failures keep their `error` line. New in `/server`: `isDatabaseUnavailableError(error)`.
  - Migrate: nothing to change. An app that wraps the worker's `logger` to turn these errors into info for the first
    minute of an outage drops the wrapper (or passes its tolerance as `databaseOutageToleranceMs`).

## 0.1.6

- Run history (#803): every recorded attempt leaves a row in the new `jobs.runs` table with the job id, queue,
  `origin`, attempt, outcome (`succeeded`, `retried`, `failed`), the failure's code, the handler's summary, start and
  finish, kept for the new `retention.runsDays` (default 30) whatever happens to the job. A handler returns a
  code-only summary with `ok({ summary: { code?, items?: { new?, skipped?, failed? }, steps? } })`; an invalid one is
  dropped with a warning and the job stays succeeded. `enqueueJob` takes `origin` (default `app`); scheduled runs are
  `schedule`, `runScheduleNow(ctx, queue, { origin })` defaults to `manual`; `Job` has `origin`. New in
  `@softure-ai/jobs`: `JobRun`, `JobRunOutcome`, `JOB_RUN_OUTCOMES`, `JobRunSummary`, `jobRunSummarySchema`,
  `JobStepOutcome`, `JOB_STEP_OUTCOMES`, `jobRunsTable`; in `/server`: `listJobRuns`, `pruneJobRuns`,
  `RunScheduleNowOptions`; in `/testing`: `listRunHistory`; in `/ui`: `JobsPanelRun` and an optional `runs` prop of
  `JobsPanel`. The admin page shows the 50 most recent runs. The worker prunes the history hourly.
  - Migrate: run `migrations/0006_create_runs.sql` with the app's other migrations (adds `jobs.jobs.origin` with
    default `app` and creates `jobs.runs`). An app without a worker adds `pruneJobRuns(ctx)` to the cron that calls
    `pruneJobs`. An app that kept its own run table and wrapped its handlers can return `ok({ summary })`, pass
    `origin` to `enqueueJob` / `runScheduleNow` instead of through the payload, read `listJobRuns`, and drop its
    table. An app with its own full dictionary for another locale adds the `runs` copy (see `messages/en.ts`).
- `reopenSyncItem(ctx, { source, itemId })` in `/server` (#811): puts a `done`, `skipped` or `failed` sync item back
  to `pending` as never tried (attempts, error code, result reference and finish time cleared), so the next
  `processSyncItem` runs it again; a `pending` item is returned unchanged; `jobs.sync_item_not_found` otherwise. It
  runs on `ctx.db`, so a transaction reopens the item together with the app's enqueue. New types
  `ReopenSyncItemInput`, `ReopenSyncItemResult`.
  - Migrate: an app that reopens items with its own `UPDATE` of the sync items table calls
    `reopenSyncItem({ ...ctx, db: tx }, { source, itemId })` inside the same transaction instead.
- The zoned-time helpers moved to `@softure-ai/core` (#783), which now exports them (`getWallClock`,
  `getZonedInstant`, `isTimeZone`, plus `getDayStartInstant` and `getLocalDateTimeInstant`). Local-time schedules
  behave exactly as before, across DST changes too. Needs `@softure-ai/core` 0.2.5 or later.
  - Migrate: nothing.
- README, "Sync state for polling": every database access inside a `processSyncItem` callback goes through the
  callback's `db`, with a provider call through `requestWithConnection` and what a rolled-back token refresh means
  (#785). On the test database a read through the outer `ctx.db` now fails at once (`@softure-ai/db` testing).
  - Migrate: a callback that calls a helper with the job's context passes `{ ...ctx, db: itemContext.db }` instead.

## 0.1.5

- Admin page (#654): `JobsPage` from `@softure-ai/jobs/next` (mount `app/admin/jobs/page.tsx`, route `panel`
  `/admin/jobs`) and the composable `JobsPanel` from the new `@softure-ai/jobs/ui`: per queue the counts, the oldest
  due job and the schedule's health with **Run now**; recent failed, cancelled and retrying jobs with **Retry** and
  **Cancel**; the sync ledger per source with a status filter and **Retry item**. Codes only, never a payload or an
  error text. New options `panelRole` (default `admin`) and `panelGuard`; new in `/server`: `listRecentJobs`,
  `runScheduleNow`, `retrySyncItem`, `getJobsRoutes`; new codes `jobs.not_a_schedule`, `jobs.sync_item_not_found`,
  `jobs.sync_item_not_retryable`; new exports `JobsFormState`, `JobsFormErrorCode`, `JobsPanelGuard`,
  `getJobsErrorMessage`. `@softure-ai/ui`, `next` and `react` are optional peers, needed only for the page.
- Migration for an app that wants the page: add `export { JobsPage as default } from "@softure-ai/jobs/next"` as
  `app/admin/jobs/page.tsx` and pass auth's role check, `jobs({ …, panelGuard: { requireRole, authorizeRole } })`
  with both imported from `@softure-ai/auth/next` (jobs cannot depend on auth, which depends on jobs). Without
  `panelGuard` the page is "not found" for everyone. An app that built its own jobs screen can drop it. Apps that do
  not mount the page change nothing.

- Alert hooks (#653): `onJobFailed(event, ctx)` runs once when a job ends `failed` (attempts used up, `failJob`,
  invalid payload, lease lost with no attempts left) with `{ queue, jobId, code, attempts, at }`;
  `onScheduleStateChanged(event, ctx)` runs once per transition of a scheduled queue between `healthy`, `failing` and
  `late` (`failing` wins over `late`) with `{ queue, state, lastFailureCode, at }`, the recovery included. Events carry
  codes and ids only. A throwing hook is logged by error kind and never fails the job or the worker. The worker checks
  schedule health once a minute, `runDueJobs` once at its end. New in `@softure-ai/jobs`: the event and hook types
  (`JobFailedEvent`, `ScheduleHealth`, `ScheduleStateChangedEvent`, `OnJobFailedHook`, `OnScheduleStateChangedHook`);
  in `/server`: `checkScheduleStates`, `getScheduleHealth`, `notifyJobFailed`, an optional `logger` on `claimJobs`
  and a fourth `options` argument on `completeJob`; in `/testing`: `recordJobHooks()`.
- Migration `0005_add_schedule_reported_state.sql` adds `jobs.schedules.reported_state` (default `healthy`). An app
  runs it with its other migrations; with `onScheduleStateChanged` set, a schedule already failing or late at the
  first check after the upgrade is reported once.
- Migration for an app: none required. An app that polls `getQueueStats` from a job of its own and keeps an
  "already alerted" state moves that into the two hooks (e.g. enqueue a mail job) and drops its own state.

- Calendar filters on local-time schedules (#651): `daysOfWeek` (ISO `1` Monday to `7` Sunday) and `daysOfMonth`
  (`1` to `31` and `"last"`) keep an `at` schedule to the local dates in its `timeZone` that match (both, when both
  are given); a day a month lacks never matches. Empty lists, out-of-range or repeated values, and a filter on an
  `every` schedule are refused at config load. New type export `DayOfMonth`; `LocalTimeScheduleOptions` gains the
  two optional fields.
- `getQueueStats` for every `at` schedule: `everySeconds` is the gap from the current slot to the next (it was the
  longest gap between the times of day), and `isLate` turns true once the second slot after the last success (or
  after a worker first saw the schedule) has passed (it was twice the longest gap). Equal for evenly spread times;
  stricter for uneven ones. `every` schedules are unchanged.
- Migration for an app: none required. An app that runs a job daily and returns early on the wrong weekday or day
  of the month moves that check into the schedule (`daysOfWeek`, `daysOfMonth`) and drops it from the handler. An
  alarm or test built on `everySeconds` of an `at` schedule with uneven times reads the new value.

## 0.1.4

- Sync state for jobs that poll a third-party source (#639): a cursor per source and a processed-item ledger, so a
  second run never acts twice on the same item, a failed item is retried a bounded number of times and an overview
  shows what passed, what failed and why. New in `@softure-ai/jobs/server`: `getSyncCursor`, `advanceSyncCursor`
  (compare-and-set; `jobs.sync_cursor_moved` when another run moved it first), `processSyncItem` (runs the callback in
  the item's transaction, so the app's writes commit with the ledger's `done`; returns `handled`, `retrying`, `failed`
  or `skipped`), `listSyncItems`, `pruneSyncItems`. New in `@softure-ai/jobs`: `skipSyncItem`, `failSyncItem`, the
  `SyncItem*` types, `SYNC_ITEM_STATUSES`, `jobSyncCursorsTable`, `jobSyncItemsTable`; in `@softure-ai/jobs/testing`:
  `listSyncState`. Error codes `jobs.sync_cursor_moved` and `jobs.sync_item_threw` with their `errors.*` copy.
- `retention.syncItemsDays` (default 90): ledger items no run met for that long are deleted by the worker's hourly
  prune (or `pruneSyncItems` from a cron).
- Migration for an app: run the module migrations (`0004_create_sync_state.sql` adds `jobs.sync_cursors` and
  `jobs.sync_items`). An app that keeps its own cursor and processed-items tables for a polling job can move to these
  (copy its rows into them, then drop its tables); nothing changes for an app that does not poll. Code or tests that
  compare the whole parsed `retention` option with `toEqual` see the new key.

## 0.1.3

- A health check of the worker's loop (#610): `runJobWorkerProcess({ healthFile })` (and `runJobWorker`) touches the
  file after each round whose claims reached the database, removes a stale one at start and its own after a clean
  stop; started with `--health`, the same entry checks the file instead of running (exit 0 when no older than
  `healthMaxAgeMs`, default five poll intervals and at least 30 s; 1 when missing or older, or without `healthFile`).
  New exports from `@softure-ai/jobs/worker`: `checkJobWorkerHealth`, `getJobWorkerHealthMaxAgeMs`, `JobWorkerHealth`.
  Off by default: an app that passes no `healthFile` sees no change.
- Migration for an app whose worker runs in Docker with a liveness check of PID 1 (`node -e "process.kill(1, 0)"`):
  after upgrading to this version, pass `healthFile: "/tmp/softure-jobs-worker.alive"` in `scripts/worker.ts` and set
  the worker service's `healthcheck.test` to `["CMD", "node", "worker.mjs", "--health"]` in the production compose
  file (and the integration one, if it has a worker). Do it in that order: an older worker does not know `--health`.
- `getQueueStats` reports a scheduled queue's last failure (#603): each `schedule` gains `lastFailedAt` (when a job of
  the queue last ended `failed`: attempts used up, `failJob`, an invalid payload or an expired lease with no attempts
  left; a retried attempt does not count), `lastFailureCode` (that job's error code, never an error's text) and
  `isFailing` (`lastFailedAt` later than `lastSucceededAt`, or a failure and no success yet). Stored in
  `jobs.schedules` in the same transaction as the failed job, so it outlives pruning; migration
  `0003_add_schedule_failures.sql` adds two nullable columns.
- Migration for an app: run the module migrations (`0003` adds the columns; failures before it are not back-filled).
  An app that kept a log of its own runs only to tell whether the latest run failed reads
  `stats.schedule.isFailing`, `lastFailedAt` and `lastFailureCode` from `getQueueStats` instead and can drop that log.
  Code or tests that compare a whole `schedule` with `toEqual` see the three new fields.

## 0.1.2

- Schedules at local times of day (#554): `schedules: { "<queue>": { at: ["09:00", "21:00"], timeZone: "Europe/Warsaw" } }`
  enqueues one run per listed local time, with the zone's offset on each date, so the run keeps its local time across
  DST changes (a skipped time runs just after the change, a repeated one once). The same "once per slot however many
  workers run" guarantee as periods, no migration. A schedule takes exactly one of `every` and `at`; `timeZone` is
  required with `at` and refused with `every`. Period schedules are unchanged. `getQueueStats` reports an `at`
  schedule's `everySeconds` as the longest gap between its times. New types `PeriodScheduleOptions` and
  `LocalTimeScheduleOptions`; `JobScheduleOptions` is their union, so code that read `schedule.every` checks
  `"every" in schedule` first.
- Migration for an app that runs a job at a local time from a host cron: add the schedule to `jobs({ schedules })`
  (to move billing's reminder mail: `"billing.access-reminders": { at: ["09:00", "21:00"], timeZone: "<zone>" }`
  after `...billingJobSchedules`, which replaces its daily UTC period), make sure the worker runs the queue's handler
  (`...billingJobHandlers` or `createBillingJobHandlers({ reminders })`), then remove the host cron entry (the deploy
  `maintain` hook) so the job does not run twice.

## 0.1.1

- Recurring schedules (#491): `jobs({ schedules: { "<queue>": { every: "1h", payload } } })`. Workers enqueue each
  period's run once, however many run (a conditional upsert of the new table `jobs.schedules`, migration
  `0002_create_schedules.sql`, in the same transaction as the job); missed periods collapse into one run; while a run
  is still live the next period joins it. A schedule's queue takes the default queue settings unless `queues` names
  it, and `queues` may be left out when schedules define them. `runDueJobs` enqueues due runs first;
  `enqueueDueSchedules` serves apps that drain from a cron. `getQueueStats` reports each queue's `schedule`
  (`everySeconds`, `lastEnqueuedAt`, `lastSucceededAt`, `isLate`). auth, mcp-access, waitlist, security and analytics
  ship their prune handlers and schedules in their `./jobs` entries.

## 0.1.0

- First version (#471): background jobs in Postgres (`jobs.jobs`). `jobs({ queues })` in `softure.config.ts`;
  `enqueueJob` inside the caller's transaction with an optional `dedupKey`; `cancelJob`, `retryJob`, `getJob`,
  `getQueueStats`, `pruneJobs`; handlers with a zod payload schema (`defineJobHandler`, `failJob`, `retryJobLater`);
  `runJobWorker` and `runJobWorkerProcess` (`@softure-ai/jobs/worker`): claim with `FOR UPDATE SKIP LOCKED` under a
  lease, a heartbeat for long jobs, fenced completion, retry with exponential backoff and jitter, a terminal `failed`
  state, pruning, and release of unfinished jobs on SIGTERM; `runDueJobs` (`@softure-ai/jobs/testing`) runs due jobs
  in-process for tests and cron-driven apps.

