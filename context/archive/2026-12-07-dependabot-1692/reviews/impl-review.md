# Implementation review: dependabot-1692

Verdict: approved.

- The diff over #1692 is the lockfile, the root `overrides`, four small source and test changes, the four OG
  snapshots and four CHANGELOG entries. No manifest of #1692's own was touched.
- The lock is written by npm (no hand-edited entries): deleting the stale root entries of the bumped packages before
  `npm install --package-lock-only` is what makes npm hoist one current copy each.
- Dropping the `fflate` and `undici` overrides was checked against a bare install of hyperframes 0.10.12 and satori
  0.64.3: `npm audit --omit=dev` reports 0 vulnerabilities, so no accepted risk is left behind.
- seo's copy of Next's list is compared with the installed Next by its own test, which passes.
- The gates and the full suite pass (see plan.md Progress).
