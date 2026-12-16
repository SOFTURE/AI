# Plan: drafts-module

## Approach
New package `modules/drafts` (`@softure-ai/drafts` 0.1.0, schema `drafts`, depends on `jobs`):

- **Tables** (`migrations/0001_create_drafts.sql`): `drafts.drafts` (id uuid, kind, subject_id, context jsonb, title,
  body, status `pending|approved|rejected|superseded|sent|failed`, version, send_at, remind_at, error_code,
  decided_by, decided_at, sent_at, superseded_by, created_at, updated_at; partial unique index one pending per
  `(kind, subject_id)`); `drafts.versions` (draft_id, version, source `generated|revised|edited`, title, body,
  feedback, actor_id, model, created_at; pk `(draft_id, version)`).
- **Options** `drafts({ llm, kinds, onApproved, onReminderDue?, workingDays?, panelRole, panelGuard? })`; a kind is
  `{ buildPrompt(input) => { system?, prompt }, output?: { schema, toDraft }, buildRevisionPrompt? }`.
- **Server**: `createDraft` (generate + `addDraft`), `addDraft` (supersedes the pending one in one transaction),
  `requestRevision`, `editDraft`, `approveDraft` (enqueues `drafts.send` at `sendAt`), `rejectDraft`, `getDraft`,
  `listDrafts`, `countPendingDrafts`, `setReminder` / `clearReminder`, `sendApprovedDraft`, `remindDueDrafts`,
  `addWorkingDays`.
- **Jobs** (`/jobs`): handlers `drafts.send` (hook result -> `sent` / `failed`; retryable errors retry until the last
  attempt) and `drafts.remind` (schedule every 5m), queues and schedules.
- **UI** (`/ui`): `DraftsInbox` (counters per kind, list), `DraftView` (context, versions, edit, ask for a change,
  approve, reject through `ActionForm`), `useDraftCounts` (polls the counts route).
- **Next** (`/next`): `DraftsPage`, `DraftPage`, server actions, `GET` counts route handler.

## Phases
1. **Package skeleton, migration, options, module test** (manifest in step with module.json, migrate + health).
2. **Server and jobs, test-first**: versions, supersede, approve -> job -> sent / failed / retry, scheduled send,
   revision with a fake LLM, edit, reject, conflicts, working days across a weekend, a holiday and a DST change,
   reminders due.
3. **UI and Next**: inbox, draft view, counts hook; UI tests of approve and revise; architecture guard.
4. **Docs**: README (twelve sections), CHANGELOG 0.1.0, root README package list if it lists modules.

## Done when
- Unit and UI tests above pass; typecheck, lint (language gate included), the package build and the PR's CI are green.

## Progress
- [x] 1 Skeleton, migration, options (748aa88): `modules/drafts` from the template, `0001_create_drafts.sql`, options schema; module.test.ts 5 tests (defaults, refusals, manifest = module.json, needs jobs, migrate + health)
- [x] 2 Server and jobs (748aa88): drafts.test.ts 15 (generation plain and structured, model failure writes nothing, supersede + DB invariant, edit/revise versions, custom revision prompt, conflicts, not_pending, lists and counts), jobs.test.ts 9 (approve -> send -> sent / failed, retry then sent, last attempt fails, scheduled send, rolled-back approve sends nothing, working-day reminder across a weekend + holiday + DST, hook throw keeps the reminder), working-days.test.ts 8 (weekend, holiday, autumn and spring DST, bounds)
- [x] 3 UI and Next (c9d6385): ui.test.tsx 7 (approve with send time, revise with a refusal shown and the text kept, edit and reject, decided view, inbox, counts hook), next.test.tsx 6 (pages, actions with the guard's actor id and revalidation, conflicts and refusals, counts route 200/403/404), architecture guard; `npm run build -w modules/drafts` keeps `"use client"` / `"use server"`
- [x] 4 Docs (ed1f41b, c9d6385): README twelve sections, CHANGELOG 0.1.0, root README layout, release plan count 39; `npx vitest run modules/drafts tests/repo`: 1416 passed

## Decisions (auto)
- The prompt builder returns `{ system?, prompt }` (what `@softure-ai/llm` takes) instead of chat messages.
- The send hook returns `ok({ externalId? })` or `err(code)` with `retryable`; a thrown error retries like a
  retryable one, and the last attempt marks the draft `failed`.
- Reminders sit on the draft row (`remind_at`), one per draft; `drafts.remind` calls `onReminderDue` and clears it.
- No `auth` dependency: `panelGuard` like alerts, its `authorizeRole` yields the actor id for versions.
