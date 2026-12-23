# Implementation review: deploy-backup-pinned-cli-1971

## Against the plan
- Both phases done as planned; plan-review F1 (the test bundles from sources, no build needed), F2 (stale map removed)
  and F3 (e2e npx stub accepts the flag) applied. The deploy examples were added to the guard's files.

## Findings
- I1 (Suggestion) npx still downloads the dependency ranges, so a deploy still needs the registry. Accepted: what runs
  is the bundle; fetching the tarball alone (research option 2) would change every call site for no gain in what runs.
- I2 (Suggestion) Apps whose CI pins an older `deploy-cli-version` keep the unbundled CLI until they move to the next
  release; `--ignore-scripts` already applies to them. The CHANGELOG says to re-run `init --force` for the templates.
- I3 (Suggestion) `--no-install` defaults fail an app that relied on npx fetching wrangler, tsx or OpenNext. Intended
  (the issue's point 3); the CHANGELOG and init's printed steps say what to install.

## Verdict
Approve.
