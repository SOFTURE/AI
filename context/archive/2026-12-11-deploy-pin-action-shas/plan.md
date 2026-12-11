# Plan: deploy-pin-action-shas

## Approach
A pure check `findUnpinnedActions(text, options)` in `@softure-ai/deploy/testing` lists every `uses:` that names a
remote action or reusable workflow (`owner/repo[/path]@ref`) whose ref is not a 40-hex commit SHA; local (`./`) and
`docker://` refs are out of scope, and `options.allowOwners` exempts first-party owners. A repository test runs it
over every tracked workflow, composite action, template and example (allowing `SOFTURE/AI`), and also asserts every
pin carries a `# vX.Y.Z` comment. Then every third-party ref is rewritten to `<sha> # <release>` from the research table.

## Phases
1. **Check and its tests (test-first).** `tools/deploy/src/testing/pinned-actions.ts` + unit tests: tag, branch,
   short SHA, quoted values, list-item and key forms, comments ignored, local and docker refs skipped, allowOwners,
   line numbers.
2. **Pin every ref and guard the repository.** Rewrite the 29 files; `tests/repo/pinned-actions.test.ts`; update the
   exact lists in the deploy tests; README of deploy (testing section), CHANGELOG.

## Done when
- The new tests pass and the repository guard is green; deploy tests, typecheck, ESLint and the language gate green.

## Progress
- [x] 1 Check and its tests (pinned-actions.test.ts 6/6) — be5a0a9
- [x] 2 Pin every ref and guard the repository (23 files; pinned-actions, deploy-workflows 319/319,
  deploy-cloudflare-action, tools/deploy and modules/backup suites green; typecheck, lint, build green) — bd4f3a3

## Decisions (auto)
- Pin to the commit the major tag points to today (the newest release of that major): no behaviour change.
- Expose the check in `@softure-ai/deploy/testing` (the issue's optional ask): small, pure, and the adopting app
  already runs its own version of it.
- First-party `SOFTURE/AI` refs stay out of the guard: inside the reusables none moves, and the examples tell the app
  to pin them to its release commit.
