---
change_id: drafts-context-patch
title: "drafts: patch a draft's context with a revision, an edit, or on its own (issue #2009)"
status: archived
roadmap_item: null
issue: 2009
branch: claude/project-thread-939iyv
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
An app keeps data about the current version with a draft: which facts the version rests on, which statements have no
source, and a change the owner asked for that a job will run later through the model. `createDraft` and `addDraft`
take `context`, but nothing after them can change it, so after a revision the context still describes the first
version. Apps work around it with their own `UPDATE drafts.drafts SET context = context || $1`, which ties them to
the table's shape and runs outside the module's lock and version check.

## Context
- Issue #2009 (labels `enhancement`, `pkg: drafts`), `@softure-ai/drafts` 0.3.0 on npm.
- `src/server/drafts.ts`: `requestRevision` and `editDraft` append a version through `appendVersion`, which locks the
  row, checks `pending` and `expectedVersion`, and updates title, body and version. `context` is only written by
  `insertDraft`.
- `drafts.context` is `jsonb NOT NULL`; the module caps it at `MAX_CONTEXT_LENGTH` JSON characters on input.

## Scope
- `contextPatch` (optional) on `requestRevision` and `editDraft`: merged into the draft's context in the same
  transaction as the new version. For a revision, the model's prompt builders get the merged context.
- `updateDraftContext(ctx, id, { patch, expectedVersion? })`: patches the context of a pending draft under
  the row lock; it adds no version. Answers the draft.
- Patch semantics: top-level keys replace the context's keys; a key whose value is `null` is removed (JSON merge
  patch at the top level). The merged context must stay within `MAX_CONTEXT_LENGTH`, else `drafts.invalid_input`.
- `editDraft` with an unchanged text and a `contextPatch` applies the patch without a version.
- README (functions table), CHANGELOG, contract doc of `DraftContext` / `Draft.context`, version 0.4.0.
- Out of scope: per-version metadata columns (a migration and a second place for the same data); the context
  stays one JSON per draft that describes the current version.

## Decisions (auto)
- Patch, not replace: the issue's workaround is `context || $1`, and a patch keeps keys the app set at creation.
- `null` removes a key, so a pending change request can be cleared in the same call that runs it.
- `updateDraftContext` does not bump `version`: a version is a text, and a reviewer's `expectedVersion` on the text
  must not break because a job noted something. It does honour `expectedVersion` so a note about version N is
  refused once the text moved on.
- `updateDraftContext` takes no `actorId`: the module has no column for who wrote the context, and a field it would
  drop would mislead.
- Minor release 0.4.0: additive API, nothing in the repository depends on drafts.

## Notes
- research skipped: the module's write paths, schema and contract were read in full (`drafts.ts`, `records.ts`,
  `schema.ts`, migrations) before the plan; no external dependency changes.
- frame skipped: the issue names the gap and the proposal; the module owner filed it.
