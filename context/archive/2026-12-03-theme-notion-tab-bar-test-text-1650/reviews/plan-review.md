# Plan review: theme-notion-tab-bar-test-text-1650

Verdict: approve. The alert sits in a test that is never published, so the fix is test-only and needs no release. A
happy-dom `Window` scoped to the one test keeps the rest of the file in the node environment, removes the regex the
rule flags, and checks the accessible text more faithfully (every `aria-hidden` subtree goes, not only the first
span). Watch: close the window after use, and show the assertion still fails when the label is missing.
