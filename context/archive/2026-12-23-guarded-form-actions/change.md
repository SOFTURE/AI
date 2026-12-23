---
change_id: guarded-form-actions
title: "ui, auth, billing, mcp-access, waitlist, privacy, connections, feature-switches, jobs, mailing: a rejected server action no longer crashes a form (issue #1966)"
status: archived
roadmap_item: null
issue: 1966
branch: claude/project-thread-jn53c7
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
A form posting to a server action keeps working when the action rejects instead of returning a state (the network
drops mid-submit, a stale server action after a deploy): it shows the module's generic error, keeps the typed
non-secret values and reports the cause, instead of throwing to the error boundary and losing the input.

## Context
- Issue #1966 (labels `bug`, `pkg: ui` and the module labels). `ActionForm` in `@softure-ai/ui` and the revoke dialog of
  `TokenManager` already catch; every other module form hands its action straight to React's `useActionState`.
- Several of these forms post without JavaScript (auth e2e runs with `javaScriptEnabled: false`), which React only
  renders from a server action reference.

## Scope
- `useGuardedActionState` (+ `guardFormAction`, `getSubmittedText`) in `@softure-ai/ui`, used by every module form.
- Rejected states per module: `core.unexpected`, typed non-secret values kept, passwords and keys never.
- A test per form, a repository guard against React's `useActionState` in package sources, changelogs.
- Out of scope: `ActionForm` (already catches; its file belongs to the parallel #1963 change), releases.

## Decisions (auto)
- One shared hook in `@softure-ai/ui` (the issue's preference), so a new form cannot miss it; the guard test enforces it.
- On the server the hook passes the raw action, so a server reference keeps its no-JavaScript form post; the client
  runs the wrapper. Hydration is unaffected (the form's `action` prop is React's dispatch either way).
- ui goes to 0.3.14 in this change (a new export) and the nine modules raise their ui range to `^0.3.14`; the
  workspace range rule needs the workspace version to satisfy it. Module entries stay under `## Unreleased`; the
  coordinator releases the batch.
- `IssueTokenFormState` (error) and `ConnectionFormState` gain an optional typed value (`name`, `username`) so those
  forms keep what was typed; additive.

## Notes
- frame skipped: the issue names the defect, the fix and the acceptance.
