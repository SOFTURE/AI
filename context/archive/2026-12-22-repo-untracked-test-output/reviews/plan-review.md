# Plan review: repo-untracked-test-output

Verdict: approve. The guard reads the same file list as the other repository tests, so it also catches untracked,
not ignored output before its first commit. The removed folders are read by no config (checked: theme-notion's
`outputDir` and `snapshotPathTemplate`, foundation/testing's configs write under ignored paths). `*-snapshots/` in
the test is wider than the ignore entry: a tracked `__snapshots__` folder of Vitest ends in `__snapshots__`, not
`-snapshots`, so Vitest snapshots are not caught.
