# Research: drafts-module

## What exists
- **alerts** (`modules/alerts/src`): `options.ts` validates functions with `z.custom`; `server/alert.ts` writes rows
  and enqueues jobs in one transaction (`enqueueJob(txCtx, ...)`); `jobs/index.ts` exports handlers, queues and
  schedules for `jobs({ queues, schedules })`; `next/page.tsx` checks `panelGuard.requireRole` and renders a `ui/`
  list from server-prepared rows; tests in `tests/support.ts` build a config with `jobs()` + the module and a PGlite
  database (`createTestDatabase`), and run jobs with `runDueJobs` from `@softure-ai/jobs/testing`.
- **feature-switches** (`src/next/actions.ts`): a `"use server"` action authorizes first, parses `FormData` with zod
  `catch`, maps unexpected failures with `safeError`, revalidates the panel route.
- **jobs**: `enqueueJob({ queue, payload, runAt, dedupKey, origin })`; handler context has `job.attempts` and
  `job.maxAttempts`, so a handler knows its last attempt; `failJob(code)` ends without retry, an `Err` retries.
- **llm**: `Llm.generateText({ system, prompt, maxChars, attributes })` -> `{ text, model }`;
  `generateStructured({ schema, ... })` -> `{ output, model }`; error codes `llm.*`.
- **core**: `getWallClock(instant, tz)`, `getZonedInstant(wall, tz)`, `isTimeZone`; calendar arithmetic on
  `Date.UTC(y, m, d + n)` keeps local time across DST (alerts' quiet hours).
- **ui**: `ActionForm` takes `(formData) => Promise<ActionResult>` with `getErrorMessage`; chat's textarea classes
  (`foundation/ui/src/ui/chat.tsx` `INPUT`) are compiled classes the architecture guard accepts.

## Gaps
- No textarea primitive in ui: the draft view writes its own `<textarea>` with ui's compiled classes.
- No module uses `@softure-ai/llm`: drafts types against `Pick<Llm, "generateText" | "generateStructured">`, a
  peer dependency, so the app's instance (or a fake) fits.

## Risks
- Two pending drafts for one subject under concurrency: a partial unique index on `(kind, subject_id) WHERE status =
  'pending'` makes it a database invariant; supersede runs in the same transaction with a row lock.
- A revision racing an edit: both lock the draft and append `current_version + 1`; the versions primary key
  `(draft_id, version)` refuses a duplicate.
- Double send: the send job has `dedupKey = draft id`; the handler marks `sent` with `WHERE status = 'approved'`.
