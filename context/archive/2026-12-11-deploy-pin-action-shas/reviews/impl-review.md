# Implementation review: deploy-pin-action-shas

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A `uses:` with an existing trailing comment would get two comments after the rewrite. | Checked: none had one; the repository test requires exactly `# vX.Y.Z` after every pin. |
| 2 | Warning | Tests that compared exact `@v7` refs would break. | Fixed in the same commit: they name the pinned SHAs; prefix matches were unaffected. |
| 3 | Suggestion | `setup-node@v6` in the Cloudflare templates could move to v7 like the rest. | Rejected here: a version change is not this change's scope; Dependabot covers it. |
| 4 | Suggestion | The guard could also flag `docker://` images without a digest. | Deferred: no workflow uses one; documented as out of scope in the README. |
