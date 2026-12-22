# Implementation review: drafts-added-source

Verdict: approve. `insertDraft` takes the source from its caller: `createDraft` passes `generated`, `addDraft`
passes `added`, so the inbox shows "written by the app" for the app's own text. Migration 0002 replaces the unnamed
CHECK by its generated name (`versions_source_check`, as 0001 created it) and relabels only first versions with no
model, which only `addDraft` could write; a test runs it against old-shape rows and a test shows the database refuses
an unknown source. The new tests failed before the fix. Two page tests that asserted the old label now assert the
new one. `DraftVersionSource` gains a member: additive, released with the next change as 0.3.0 (CHANGELOG
`Unreleased`).
