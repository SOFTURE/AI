---
change_id: drafts-module
title: "drafts: a new package, an approval inbox for AI-written messages"
status: archived
archived_at: 2026-12-16
roadmap_item: null
issue: 1800
branch: claude/project-thread-552v4a
created: 2026-12-16
updated: 2026-12-16
---

## Intent

Apps that let AI write on the user's behalf (replies to inbound mail, follow-ups, outreach, posts) need the same review
step: the AI drafts, a person reads, edits or asks for a change, and only an approved draft goes out. Issue #1800 (owner
approved the new package) asks for `@softure-ai/drafts`: drafts with versions, generation and revision through
`@softure-ai/llm`, supersede per subject and kind, approve -> a jobs send through the app's hook -> `sent` / `failed`,
scheduled send, working-day reminders, and an inbox UI with a counts hook for a nav badge.

## Context

- Model module: `modules/alerts` (jobs queue + handlers, options with functions through `z.custom`, a panel guard
  instead of a hard `auth` dependency, an admin page in `next/`, rows prepared on the server for `ui/`).
- `@softure-ai/llm` (`foundation/llm`): `generateText` / `generateStructured` take `{ system, prompt }`, return
  `Result`; `fakeModel()` in `/testing`. No module uses it yet.
- `@softure-ai/core` zoned time: `getWallClock`, `getZonedInstant`, `isTimeZone` (alerts' quiet hours use them).
- `@softure-ai/ui`: `ActionForm`, `Button`, `Card`, `FormError`; no textarea field (chat's composer classes exist).

## Constraints

- New package `modules/drafts`, copied from `templates/package/`, version 0.1.0, runtimes node and workers.
- English only in code; copy in `src/messages/en.ts`.
- No hard dependency on `auth`: the panel takes a guard like alerts.
- The LLM is the app's `createLlm` instance passed in the options; the package never picks a provider.

## Done

- New package `@softure-ai/drafts` 0.1.0 (`modules/drafts`): drafts with versions, generate and revise through
  `@softure-ai/llm`, supersede, approve -> `drafts.send` -> `onApproved` -> sent / failed, scheduled send, working-day
  reminders, inbox and draft pages with server actions, counts route and `useDraftCounts`; 55 package tests.

## Notes

- frame skipped: the issue states the problem and the owner approved the package.
- First publish of a new package needs the `NPM_TOKEN` secret (scripts/release/README.md, "First release of a new
  package"); the release itself rides the next combined release.
- Archived 2026-12-16: `@softure-ai/drafts` 0.1.0 ships the approval inbox of issue #1800.
