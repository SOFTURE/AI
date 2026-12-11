---
change_id: quality-review-report-pr-token
title: "quality-review: the report pull request runs the app's checks (#1750)"
status: archived
roadmap_item: null
issue: 1750
archived_at: 2026-12-11
branch: claude/project-thread-yihaph
created: 2026-12-11
updated: 2026-12-11
---

## Intent

The reusable `quality-review.yml` pushes the report branch and opens the report pull request with `GITHUB_TOKEN`.
GitHub does not start new workflow runs for events made with `GITHUB_TOKEN`, so an adopting app's `pull_request`
checks never really run on the report pull request (they show up as runs that fail with zero jobs). The owner merges
the report, and the main branch's last pull request carries a red CI until someone re-runs the checks by hand (#1750).
Let the app give the workflow a token whose events do start workflows, and tell the merging session what to do when
it does not.

## Scope

- `.github/workflows/quality-review.yml`: optional secret `PULL_REQUEST_TOKEN`; the `deliver` job checks out, pushes
  and opens or updates the pull request with it when set, with `GITHUB_TOKEN` otherwise; without it the pull request
  body and the run log say the checks did not run and how to run them before merging.
- `tools/quality-review/examples/*.yml`, `README.md` (Adoption, Inputs/secrets, Triage), `CHANGELOG.md`.
- `tests/repo/quality-review-workflow.test.ts`.
- No CLI source change.

## Notes

- Research and framing: skipped. The cause is GitHub's documented rule (events triggered by `GITHUB_TOKEN`, except
  `workflow_dispatch` and `repository_dispatch`, do not create new workflow runs), confirmed by reading the `deliver`
  job: both `git push` and `gh pr create` use `github.token`.

## Decisions (auto)

- Both asks of the issue: the optional token (option 1) and the documented re-run step as the fallback (option 2).
- One secret `PULL_REQUEST_TOKEN` (a fine-grained personal access token or a GitHub App installation token with
  Contents and Pull requests write on the repository), not a GitHub App id and key pair: the caller can mint an App
  token in its own workflow and pass it, so one secret covers both. Optional, so existing callers keep working.
- The token is used only in the `deliver` job (which already holds the write permissions and has no API key); the
  review job never sees it.
- SOFTURE/AI's own caller is unchanged: the repository has no such secret, so it keeps the fallback note.
- Release: `@softure-ai/quality-review` minor (new optional secret, nothing depends on the package).

## Done

- `.github/workflows/quality-review.yml`: optional secret `PULL_REQUEST_TOKEN`; the `deliver` job pushes and opens
  the report pull request with it, so the app's `pull_request` checks run; without it the pull request body and the
  run log say how to run the checks before merging. README (Adoption step 4, secrets, Triage), both examples and the
  CHANGELOG document it. Closes #1750. Released in `@softure-ai/quality-review` 0.4.0.
