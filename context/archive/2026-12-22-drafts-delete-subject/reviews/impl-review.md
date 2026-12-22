# Implementation review: drafts-delete-subject

Verdict: approve. `deleteDrafts` validates the subject and kind with the same bounds as the writes and deletes in one
statement; the cascade removes the versions, which a test counts, and a queued send of a deleted approved draft is
skipped without calling the app's hook. The privacy contributor clears `versions.actor_id` and `drafts.decided_by`
for the user in one transaction and leaves other users' ids and the drafts themselves; the manifest and module.json
declare `deletes: true` with exports off, and core's check that a contributor matches the flags passes. New tests
failed before the change. The API is additive: 0.3.0 in `package.json`, `module.json`, the manifest and the
lockfile, CHANGELOG and README §1, the functions table and §11 updated.
