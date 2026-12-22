# Plan review: drafts-delete-subject

Verdict: approve. `deleteDrafts` is one statement and relies on the existing cascade, so no version row can outlive
its draft; a queued send of a deleted draft is already skipped. The privacy contributor only clears ids the module
itself stores and keeps the drafts, which belong to the app's subject. Both additions are new exports, so 0.3.0 is a
minor with no range to break. Tests cover the subject filter, the kind filter, input bounds and the other user's ids.
