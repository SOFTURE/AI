# Plan review: drafts-added-source

Verdict: approve. The source is passed by the caller instead of being hard-coded, so `createDraft` is unchanged and
`addDraft` tells the truth. The migration only widens the CHECK and relabels rows that provably came from `addDraft`
(first version, no model). A new member of `DraftVersionSource` is additive; an app that switches over it
exhaustively gets a compile error that points at the new label, which is the intent.
