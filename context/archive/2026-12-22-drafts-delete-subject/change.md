---
change_id: drafts-delete-subject
title: "drafts: delete a subject's drafts and clear a deleted user's ids"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-0do8ii
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
README §11 tells an app to delete the drafts that hold a person's data with its own subject, but the module has no
delete function: an app can only list drafts (500 at most per call) and has no way to remove them or their versions.
The user ids the module stores itself (who asked for a version, who approved or rejected a draft) stay after the
user's account is deleted, since the module takes no part in a GDPR deletion. The module has to give the app a
deletion path and play its part in the user deletion.

## Context
- `src/server/drafts.ts` has no delete; `versions` rows cascade from `drafts` (`ON DELETE CASCADE`), and
  `superseded_by` is `ON DELETE SET NULL`.
- `src/index.ts` and `module.json` declare `privacy: { exports: false, deletes: false }`; `defineModule` requires a
  `deleteUserData` exactly when `privacy.deletes` is true (`foundation/core/src/module.ts`).
- The send job skips a draft that is gone (`sendApprovedDraft` answers `skipped`), so deleting an approved draft
  with a queued send is safe.
- User ids live in `versions.actor_id` and `drafts.decided_by`. Subjects and contexts are the app's: the module
  does not know which person a subject is about.

## Scope
- `deleteDrafts(ctx, { subjectId, kind? })` in `@softure-ai/drafts/server`: deletes every draft of the subject (of
  that kind, when given), in every status, with its versions, in one statement; answers the number of drafts deleted.
  `drafts.invalid_input` for a subject or kind out of bounds.
- Privacy contributor: `privacy.deletes: true`; `deleteUserData` clears `versions.actor_id` and `drafts.decided_by`
  of the user in one transaction. Exports stay off.
- README §1, §11, CHANGELOG, version 0.3.0 (with `drafts-added-source`).
- Out of scope: an export of the user's data (the module keeps only ids of who acted, not content about the user).

## Decisions (auto)
- One `DELETE ... WHERE subject_id = $1 [AND kind = $2]`: atomic, and the cascade removes the versions with it.
- The user deletion clears ids rather than deleting drafts: a draft is about the app's subject, not about the
  reviewer, and its history stays useful without the name.
- Minor release 0.3.0: the API is additive, nothing in the repository depends on drafts, and 0.2.0 was never
  published.

## Notes
- research skipped: the module's delete paths, schema and the core privacy contract were read in full before the plan.
- frame skipped: a missing function the README already promises.
