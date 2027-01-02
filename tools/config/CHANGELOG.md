# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/config`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## Unreleased

- New bin `softure-check-install`: run it right after `npm ci`. It reads `package-lock.json` and exits 1 naming every
  optional package the lockfile resolves for this machine (`os`, `cpu`, `libc`) whose dependent is installed but which
  is missing or at another version on disk. npm treats a failed download of an optional dependency as non-fatal and
  logs it only at the `verbose` level, so `npm ci` can exit 0 without a native platform package (esbuild's
  `@esbuild/linux-x64`, rollup's, swc's) and the tool that needs it fails later. Packages of other platforms and
  optional dependencies of packages left out by `--omit` are not required.
- Migration for an app: in CI, follow each `npm ci` with `npx --no-install softure-check-install` and install once
  more when it fails (README, "Install check").

## 0.3.1

- The language gate skips the owner fields of `owner_queue_pending[]` in `context/state.json` too (#2027): the owner
  entries waiting for a release, which `@softure-ai/skills` writes there in `chatLanguage`, no longer fail the
  pre-commit hook. Every top-level `owner_queue*` array of `state.json` is read the same way.

## 0.3.0

- New typed rule `softure/shown-locators` (#1661), on in the fixtures' test files (`e2e/**`, `integration/**` by
  default): a page-level `locator` / `getByText` / `getByLabel` / `getByPlaceholder` / `getByTestId` / `getByAltText` /
  `getByTitle` call on a Playwright `Page` or `Frame` must be wrapped in `shown(…)` from `@softure-ai/testing/playwright`
  (0.8.0), so it never matches React's hidden streamed copy of the page. `getByRole`, locators chained from a locator,
  `has` / `hasNot` option values and `.and(…)` arguments are exempt. `fixtures.shownLocators: false` turns it off; `softurePlugin` and
  `shownLocatorsRule` are exported for other configs.
- Migration for an app: with a fixtures module named, `npm run lint` now reports unwrapped page-level locators in the
  test files: wrap them in `shown(…)` (a local `shown` passes too, the rule goes by the name), or set
  `fixtures.shownLocators: false` for a while. An app's own copy of the rule can go.

## 0.2.1

- The language gate skips an owner entry's title too (#1653): the checkbox line under `## Owner decisions and checks`
  and `## Before the next release` (a ticked one with its `— done/declined/later: …` tail), the `- **Owner step:**` /
  `- **Owner check:**` line of a `## Roadmap handoff`, and its copy in `context/state.json` `owner_queue[].text`.
  WORKFLOW §12.1.1 has the title written in `chatLanguage`, and its id is derived from it, so it cannot be re-worded;
  before, a commit that staged `roadmap.md` or `state.json` with such an open entry was refused. The same lines under
  any other heading stay checked.

## 0.2.0

- The ESLint fixtures rule also restricts `test` from `@softure-ai/testing/playwright` (#1639), the base the
  recommended fixtures extend: a spec that took `test` from it bypassed the app's fixtures. `expect` stays allowed; an
  app whose `fixtures.module` is `@softure-ai/testing/playwright` itself keeps importing `test` from it.
- `fixtures.rules`: extra rules for the same test files (e.g. `no-restricted-syntax` guards), next to the preset's
  `no-restricted-imports` entry, which it may not set.
- Migration for an app: an app that wrote its own `no-restricted-imports` entry for both modules can drop it and move
  its other test-file rules into `fixtures.rules`. A spec that imports `test` from `@softure-ai/testing/playwright`
  now fails lint: import it from the app's fixtures.

## 0.1.9

- The language gate skips the alert texts of `ops/grafana/rules.json` (#1595): the folder `title`, each rule's `title`
  and the values of its `annotations`, which Grafana puts into the alert mail the owner reads. Every other value of
  the file (uids, receiver, group, queries, labels) stays checked.
- Migration for an app: an app that moved its rules to `ops/grafana/pl/rules.json` to pass the gate can move them back
  to `ops/grafana/rules.json` and drop `--rules`.

## 0.1.8

- The language gate skips owner fields (#1590): the sub-items of an owner entry (`- why:`, `- steps:`, `- done:` /
  `- yes:`, `- no:`, `- later:`, `- refs:`, `- title:`, `- what:`, `- origin:`, `- kind:`) under
  `## Owner decisions and checks`, `## Before the next release` and a change's `## Roadmap handoff`, and their copies
  in `context/state.json` (`owner_queue[]`) and `context/workflow.json` (`routines.packageUpdates`), which the rule
  `@softure-ai/skills` installs has written in `chatLanguage`. The checkbox line and everything else stay checked.
- Migration for an app: nothing to do; owner fields in `chatLanguage` no longer turn `npm run lint` red.

## 0.1.7

- `--since <commit>` for `softure-context-only-push` and `softure-merge-push-scope` (#1371), so a CI job, which has
  no upstream, can skip the heavy jobs for a push that changes only `context/` or only merges the main branch in.
  The range is `<commit>..HEAD` instead of `@{push}..HEAD`; `softure-merge-push-scope` then reads the main branch on
  `origin`. An unknown commit (a force push, all zeros) answers "not context-only" and `full`. A usage error exits 2.
  The README ("The same checks in CI") has a workflow recipe.
- Migration for an app: nothing to do; without `--since` both bins behave as before.

## 0.1.6

- The language gate checks only a merge's own lines (#1047): during a merge (`MERGE_HEAD` present),
  `softure-check-language <file>...` drops a hit whose line is in the version of the file in `HEAD` or in a merged
  head, so a merge of the main branch is no longer refused for Polish text the main branch already carries. A line
  written while resolving the merge still fails; a git error checks the file in full; `--all` and `--commit-msg` are
  unchanged.
- Migration for an app: nothing to do. The `<!-- language: pl -->` markers added inside a merge commit only to get it
  through the gate can be removed.

## 0.1.5

- The lefthook preset has a third `pre-push` speed (#868): a push that only merges the already-tested main branch
  into the branch runs typecheck, ESLint, the language gate and the tests related to the files the branch changes
  (`vitest related`), not the full suite. The new bin `softure-merge-push-scope` decides it. An incoming migration,
  dependency manifest or lockfile, test setup or tool config (a built-in list plus `fullSuiteOn` globs in the app's
  `package.json` under `"@softure-ai/config"`), new code of the branch, no upstream or a git error run the full suite,
  as before. `softure-context-only-push` is unchanged.
- Migration for an app that extends the preset: nothing to do; the `test` job gains a second `skip` entry
  (`npx softure-merge-push-scope is-merge`) and a new job `test-related` follows it. An app that runs its tests through
  another command than `vitest` sets `test-related`'s `run` to
  `npx softure-merge-push-scope related -- <its related-test command>` in its `lefthook.app.yml`. An app that wants the
  full suite on every push sets `test`'s `skip` back to `npx softure-context-only-push` alone and `test-related` to
  `skip: true` (README, "A push that only merges the main branch in"). An app whose main branch is not `main`,
  `master` or the remote's `HEAD` names it as `mainBranch` in `context/workflow.json`.

## 0.1.4

- The lefthook preset skips typecheck, ESLint and the tests on `pre-push` when the push changes only files under
  `context/` (#641); the language gate still runs. The condition is the new bin `softure-context-only-push`
  (`git diff @{push} HEAD`; no upstream or any other file: everything runs). Roadmap and change-state pushes cost
  seconds instead of a full suite.

## 0.1.3

- The language gate skips a verbatim quote marked in Markdown with `<!-- language: pl -->` … `<!-- /language -->`, on
  one line or around several (#517). An app no longer has to drop every check of `context/` because its workflow
  artifacts quote the owner. An opening marker that is never closed is a hit.
- README and the lefthook preset: an app changes one job of the preset (the Next.js typecheck
  `next typegen && tsc --noEmit`, a skipped language check) in a file it lists after the preset in `extends`
  (#518). Before, the README said to name the job in the app's `lefthook.yml`, where lefthook keeps the preset's `run`.
  A test runs `lefthook dump` on that setup.

## 0.1.2

- Installs and lints in a Next.js app on ESLint 9, found adopting the package (#384):
  - The optional peers accept what Next's ESLint stack uses: `eslint` and `@eslint/js` `^9.22.0 || ^10.0.0`,
    `globals` `>=14.0.0`, `typescript-eslint` `^8.46.0`. Before, `npm install` failed with `ERESOLVE`.
  - The type-checked rules cover TypeScript files only, and typescript-eslint's parser is set for them after
    `extends`. The README's Next example no longer fails on `.mjs` files with "requires type information".
  - The preset reuses the `@typescript-eslint` plugin a config in `extends` registers, so a second installed copy of
    typescript-eslint no longer fails with "Cannot redefine plugin".
  - README: overriding `noUncheckedIndexedAccess` while an app adopts the tsconfig base, skipping the language file
    checks of the lefthook preset, and the cost of the type-checked rules.

## 0.1.1

- No change for an app: the code and presets are those of 0.1.0. This is the first version published through the
  package's npm trusted publisher (OIDC, `release.yml`) with no token; 0.1.0 needed `NPM_TOKEN` as a new package.

## 0.1.0

- First version (#327): one place for the tooling config every SOFTURE app used to copy.
- `@softure-ai/config/eslint`: `createSoftureEslintConfig({ tsconfigRootDir })`, a flat config with the recommended
  JS and type-checked TypeScript rules and the build output ignored. Next.js rules come in through `extends`. Two test
  rules: integration tests import nothing from the app's source (`integration/**`, `@/*` by default), and with
  `fixtures: { module }` the tests take `test` from the app's fixtures instead of `@playwright/test`.
- `@softure-ai/config/tsconfig.json`: the base compiler options of a Next app, targeting ES2023, the target the
  packages are built and tested for.
- `presets/lefthook.yml`: pre-commit (typecheck, ESLint on the staged files, language gate), commit-msg (language
  gate) and pre-push (typecheck, lint, language gate, tests).
- `softure-check-language`: the language gate this repository runs, as a bin: Polish text outside `messages/`
  dictionaries and `pl/` folders fails it. Its functions are exported from `@softure-ai/config/language`.
