# Plan: dependabot-1865

## Approach

One phase on master with #1865's manifests: rebuild `package-lock.json` from master's lock (the dependabot-1692
recipe), then follow the new versions in the tests and fixtures that pin their old behaviour. Run the gates over the
whole tree, since the lockfile reaches every package.

## Decisions (auto)

- D1 Open a new pull request from the thread's session branch instead of pushing to Dependabot's branch: AGENTS.md
  (Dependabot pull requests) wants a red Dependabot PR carried by a change of its own.
- D2 Rebuild the lock from master's: delete every entry of the bumped packages, run
  `npm install --package-lock-only --ignore-scripts`, check that no workspace-only copy is left.
- D3 Follow the new versions in tests, not in shipped code: drop the assertion typescript-eslint 8.76 calls
  unnecessary; regenerate the DropdownMenu entry of `notion-slots.json` (the submenu the case opens with
  `defaultOpen` now renders, as the case intends); move the satori pin test to 0.67.0; regenerate the three Popover
  baselines (the content now sits under its anchor, radix-ui 1.9).
- D4 No theme-notion source changes, so the NOTION · Design System artifact stays as it is.
- D5 Release after the merge every package whose `dependencies` or `peerDependencies` range moved; devDependency-only
  packages need none.

## Phase 1 (test-after)

- Files: `package-lock.json`, the 15 manifests of #1865, `modules/blog/tests/module.test.ts`,
  `themes/theme-notion/tests/fixtures/notion-slots.json`, `tools/marketing-kit/tests/satori-isolation.test.ts`,
  `themes/theme-notion/visual/baselines/*/Popover.png`.
- Done when: `npm ci` succeeds from the lock, one root copy of each bumped package, and typecheck, lint (with the
  language gate), the full test suite, the theme-notion visual suite and build pass.

## Progress

#### Automated
- [x] Phase 1: lock rebuilt; tests follow the new versions; gates green. — ea06e04 (verified by agent: `npm ci` exit 0;
  one root copy of `@playwright/test` 1.66.1, no workspace-only copies; typecheck, lint with the language gate and
  build exit 0; full suite 16956 passed, 383 skipped; theme-notion Popover visual case 20/20 with `--repeat-each 5`
  after the baselines were regenerated)
