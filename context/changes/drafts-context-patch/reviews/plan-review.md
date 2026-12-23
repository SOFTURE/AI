# Plan review: drafts-context-patch

Verdict: approve. The patch is applied to the row locked in the same transaction as the version, so it cannot race a
concurrent revision or a context note, and `expectedVersion` keeps a note about an old version from landing on a newer
one. The merged size is checked against the same limit as creation. `updateDraftContext` adds no version, so a
reviewer's open view is not invalidated by a job's note. The revision prompt gets the merged context, so the stored
context stays "what the AI saw". Tests cover merge, removal, conflict, not pending, not found and the size limit; the
API is additive, so 0.4.0 breaks no range.
