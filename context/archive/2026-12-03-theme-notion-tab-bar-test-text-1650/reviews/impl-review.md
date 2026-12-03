# Implementation review: theme-notion-tab-bar-test-text-1650

Verdict: approve. The status test now reads the accessible text from a happy-dom document: every `aria-hidden`
subtree is removed and `textContent` is compared, so no tag-stripping regex remains in the file and the rule has
nothing to flag. The window is closed in `finally`, the rest of the file keeps the node environment, and an added
`toContain` pins that the mark itself is still hidden. The assertion is stronger than before: hiding the status label
makes it fail, where the old regex version passed. Nothing under `src/` changed, so no release, CHANGELOG entry or
Design System artifact update is due. No findings.
