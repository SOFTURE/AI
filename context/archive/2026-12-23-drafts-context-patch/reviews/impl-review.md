# Implementation review: drafts-context-patch

Verdict: approve. `contextPatch` on `requestRevision` and `editDraft` is merged into the row locked in `appendVersion`,
so the context and the new version land in one write; a failed model call or a stale `expectedVersion` leaves the
context as it was (tested). `updateDraftContext` and an unchanged-text edit with a patch share `patchContext`: same
lock, `pending` and `expectedVersion` checks, no new version. `null` removes a key, and the merged size is checked
against `MAX_CONTEXT_LENGTH` before the write. The revision prompt is built from the merged context read before the
model call; a note written by `updateDraftContext` during that call is kept, since the patch is applied to the locked
row. New tests failed before the change. Additive API: 0.4.0 in `package.json`, `module.json`, the manifest and the
lockfile, CHANGELOG and the README functions table updated.
