# Implementation review: deploy-init-pins-release-commit

Verdict: approved.

- Intent 1: a release build stamps `dist/release-commit.json`; init's default ref is that commit (simulated release
  build, all callers pinned, header says pinned). Intent 2: `--workflows-ref=master` accepted with the warning (test).
  Intent 3: no stamp → master + warning (existing tests unchanged).
- A stale stamp of another version is ignored (parse test); a release run whose HEAD is no SHA fails the build.
- The stamp is read relative to the module: `dist/release-commit.json` for both the bundled bin and `dist/init/`.
- Follow-up after release: confirm the npm tarball of 0.7.30 carries the stamp with the tag's commit.
