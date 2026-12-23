# Changelog

Newest first. Each version lists what changed for an app that uses the module. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## 0.4.0

- A draft's context follows its versions (#2009): `requestRevision` and `editDraft` take `contextPatch`, merged into
  the context in the same transaction as the new version (a revision's prompt builders get the merged context), and
  `updateDraftContext(ctx, id, { patch, expectedVersion? })` patches a pending draft's context without a new version,
  e.g. to note a change the owner asked for that a job runs later. A patch's keys replace, a key set to `null` is
  removed; the merged context stays within `MAX_CONTEXT_LENGTH`. An app that wrote `drafts.context` with its own
  `UPDATE` can drop it. `DraftContextPatch` and `UpdateDraftContextInput` are exported.

## 0.3.0

- `deleteDrafts(ctx, { subjectId, kind? })` in `@softure-ai/drafts/server` deletes every draft of a subject (of one
  kind, when given), in every status, with all its versions, and answers how many went (#1876). A queued send of a
  deleted draft is skipped.
- The module takes part in a GDPR deletion (`privacy.deletes: true`): deleting a user clears their id from
  `versions.actor_id` and `drafts.decided_by` and keeps the drafts (#1876). `clearUserFromDrafts` is exported for
  apps without `@softure-ai/privacy`.
- A draft the app wrote itself (`addDraft`) gets the version source `added` ("written by the app") instead of
  `generated` ("written by AI") (#1876). Migration 0002 widens the source check and relabels the first versions
  `addDraft` stored before (a first version with no model). `DraftVersionSource` and `DRAFT_VERSION_SOURCES` gain
  `added`, and an app that overrides `messages.source` adds a label for it.

## 0.2.0

- A draft kind takes `tools` (an AI SDK `ToolSet`, or a builder from `{ kind, subjectId, context }`) and `maxSteps`,
  passed to the model for the first version and for revisions, so the model can research the subject before it
  writes (#1861). A kind without tools sends what it sent before. `DraftTools` is exported.
- The `@softure-ai/llm` peer range is `^0.4.2` (the first version with `tools` and `maxSteps`).

## 0.1.0

- First version (#1800): drafts per kind and subject with versions (generated, revised, edited), `createDraft` and
  `requestRevision` through the app's `@softure-ai/llm` client (plain text or a kind's output schema), `addDraft` for
  drafts the app writes itself, `editDraft`, supersede of the pending draft for the same subject and kind (a partial
  unique index keeps one), `approveDraft` -> the `drafts.send` job -> the app's `onApproved` -> `sent` or `failed`
  (retryable failures retry until the last attempt), scheduled send, reminders on a working-day calendar per time
  zone (`setDraftReminder`, `addWorkingDays`, the `drafts.remind` schedule), the inbox and draft pages with their
  server actions, the counts route and the `useDraftCounts` hook for a nav badge.
