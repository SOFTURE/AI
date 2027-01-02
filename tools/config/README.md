# @softure-ai/config

The tooling config every SOFTURE app shares: an ESLint flat config preset, a tsconfig base, git hooks for
lefthook and the language gate (`softure-check-language`). One place to change a rule for every app, so the copies
stop drifting.

```bash
npm install --save-dev @softure-ai/config eslint @eslint/js typescript-eslint globals lefthook
```

The ESLint packages are optional peers: an app that only wants the language gate or the tsconfig skips them. The
preset runs on ESLint 9.22 or later and on ESLint 10; a Next.js app stays on ESLint 9 until the plugins in
`eslint-config-next` support 10. Keep one copy of `typescript-eslint` (`npm ls typescript-eslint`): when a config in
`extends` registers its own `@typescript-eslint` plugin, the preset reuses it, but its rules come from the copy the app
installed.

## ESLint

```js
// eslint.config.mjs
import nextVitals from "eslint-config-next/core-web-vitals";
import { createSoftureEslintConfig } from "@softure-ai/config/eslint";

export default createSoftureEslintConfig({
  tsconfigRootDir: import.meta.dirname,
  extends: [...nextVitals],
  fixtures: { module: "./fixtures", exempt: ["e2e/fixtures.ts"] },
});
```

| Option | Default | What it does |
|---|---|---|
| `tsconfigRootDir` | (required) | The folder of the app's `tsconfig.json`, for the type-checked rules. |
| `extends` | `[]` | Configs placed after the base rules (Next's flat configs, the app's own rules); they win. |
| `ignores` | build output | Extra ignored paths; `dist/`, `.next/`, `next-env.d.ts`, `coverage/` and the Playwright reports are always ignored. |
| `integration` | `{ files: ["integration/**"], appSource: ["@/*"] }` | Integration tests are a black box: no import matches `appSource` (gitignore-style patterns, as in `no-restricted-imports`). Add relative patterns such as `"**/lib/**"` when the tests could reach the source without the alias. `false` turns it off. |
| `fixtures` | off | `{ module, files?, exempt?, rules?, shownLocators? }`: tests (`e2e/**` and `integration/**` by default) import `test` from `module`, not from `@playwright/test` or `@softure-ai/testing/playwright` (whichever of the two is not `module` itself); `expect` and the rest stay allowed. `exempt` names the fixtures file itself, which has the import rule off. `rules` adds the app's own rules for the same files (e.g. `no-restricted-syntax` guards against `waitForTimeout`), so the app keeps the preset's entry; `no-restricted-imports` there throws, the preset sets it. `shownLocators` (default on) adds `softure/shown-locators` on the same files; `false` turns it off. |

**`softure/shown-locators`.** While Next streams a page, React keeps a late Suspense boundary in
`<div hidden id="S:0">` until it swaps it in, so a page-level locator matches the streamed part twice and fails strict
mode. In the fixtures' test files, a `locator` / `getByText` / `getByLabel` / `getByPlaceholder` / `getByTestId` /
`getByAltText` / `getByTitle` call on a Playwright `Page` or `Frame` (or a `Page | Locator` scope) must be the direct
argument of `shown(…)` from `@softure-ai/testing/playwright`. The receiver is known by its type, whatever it is called;
`getByRole` (it skips hidden subtrees), locators chained from a locator, `has` / `hasNot` option values and `.and(…)`
arguments (an app's own `shown`) are exempt.
The rule needs type information, so it checks TypeScript files only. Another flat config can register the plugin
itself: `plugins: { softure: softurePlugin }`, `rules: { "softure/shown-locators": "error" }`.

The type-checked rules cover TypeScript files (`.ts`, `.tsx`, `.mts`, `.cts`), which typescript-eslint's parser
reads with `projectService`. That parser is set after `extends`, so Next's own parser cannot take its place; an app
tunes it by passing other `parserOptions` for those files in `extends` (only `projectService` and `tsconfigRootDir` are
fixed). JavaScript files (`*.config.mjs`, scripts) get the recommended JavaScript rules and whatever `extends` adds,
without type information. A TypeScript file outside the app's `tsconfig.json` `include` fails with "was not found by
the project service": add it to `include` or to `ignores`.

Run ESLint with `--max-warnings 0`: a warning that passes locally fails CI. The type-checked rules make a full run
slower (a large app takes a minute or more), and an app adopting the preset meets errors its old config let through
(`no-unnecessary-type-assertion`, `no-base-to-string`, `require-await`, `no-unsafe-*`): fix them, or turn a rule off in
`extends` for a while and record why.

## tsconfig

```json
{
  "extends": "@softure-ai/config/tsconfig.json",
  "compilerOptions": { "plugins": [{ "name": "next" }] },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

The preset holds compiler options only: `include` and `plugins` resolve relative to the file that declares them, so
they stay in the app. It targets ES2023, the target the `@softure-ai/*` packages are built and tested for.

The base sets `noUncheckedIndexedAccess`, which an app written without it meets as many errors at once (an index or
`Record` read is `T | undefined`). An app that adopts the base before fixing them overrides that one option for a while:

```json
{ "extends": "@softure-ai/config/tsconfig.json", "compilerOptions": { "noUncheckedIndexedAccess": false } }
```

## Git hooks (lefthook)

```yaml
# lefthook.yml
extends:
  - node_modules/@softure-ai/config/presets/lefthook.yml
```

| Hook | Jobs |
|---|---|
| `pre-commit` | `tsc --noEmit`, ESLint on the staged files, the language gate on the staged files (in parallel; a Markdown-only commit skips the first two) |
| `commit-msg` | the language gate on the message |
| `pre-push` | `tsc --noEmit`, `eslint .`, the language gate on every tracked file, `npm test` (stops at the first failure); a push that changes only `context/` runs the language gate alone; a push that only merges the tested main branch in runs `vitest related` for the branch's files instead of `npm test` |

A push of workflow artifacts alone (roadmap or change state under `context/`) skips typecheck, ESLint and the tests:
their `skip` condition is `npx softure-context-only-push`, which exits 0 only when every file the push of the current
branch changes (`git diff @{push} HEAD`, so a merge that brings in code counts) is under `context/`. A branch without
upstream, nothing to push, or a git error runs everything. ESLint runs without `--cache` on purpose: the rules are
type-aware, and the cache keys a file by its own content, so a type change in one file would leave stale results for
the files that use it.

### A push that only merges the main branch in

Right before a change branch is merged, the main branch has often moved, and the branch pushes nothing but that merge.
The incoming code is tested on the main branch and the branch's own code was tested at its last push, so the full
suite would only repeat both. For such a push the `test` job is skipped (`npx softure-merge-push-scope is-merge`) and
the `test-related` job runs `npx vitest related --run --passWithNoTests <files the branch changes>` instead
(`git diff --name-only <merge base with the main branch> HEAD`, deletions left out). Typecheck, ESLint and the language
gate run as on any push. CI and the release gate keep running the full suite.

`softure-merge-push-scope` calls a push a merge only when every new commit of `@{push}..HEAD` that is not already on
the upstream main branch either touches only `context/` or is a merge whose other parents are on the upstream main
branch, and at least one such merge is there. The full suite runs instead when:

- the branch pushes code of its own, merges another branch, or merges main-branch commits not yet on the remote;
- the merge brings in (`git diff @{push} HEAD`) a migration (`migrations/`, `*.sql`, `prisma/`, `drizzle/`), a
  dependency manifest, lockfile or runtime pin (`package.json`, `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`,
  `bun.lock`, `.npmrc`, `.nvmrc`, …), a test setup (`vitest.config.*`, `vite.config.*`, `playwright.config.*`,
  `*.setup.ts`, `setup-tests.ts`, …) or a tool config (`tsconfig*.json`, `eslint.config.*`, `lefthook*.yml`,
  `next.config.*`, `.env*`, …);
- the merge brings in a file the app lists in its `package.json`:

  ```json
  { "@softure-ai/config": { "fullSuiteOn": ["db/**", "scripts/seed.ts"] } }
  ```

  (`**` any folders, `*` within one name, `?` one character, matched against the path from the repository root);
- the branch has no upstream, nothing new is pushed, no main branch is found, or git fails.

The main branch is `mainBranch` of `context/workflow.json` when the app has one, else the remote's `HEAD`, else
`main`, else `master`, on the remote the branch pushes to. A failing bin never skips the full suite: `is-merge` then
exits non-zero, so `test` runs (at worst `test-related` runs too).

An app whose tests run through another command gives it to `test-related` after `--`; the files are appended:

```yaml
# lefthook.app.yml
pre-push:
  jobs:
    - name: test-related
      run: npx softure-merge-push-scope related -- npx vitest related --run --passWithNoTests --project unit
```

An app that wants the full suite on every push drops the third speed in the same file:

```yaml
# lefthook.app.yml
pre-push:
  jobs:
    - name: test
      skip:
        - run: npx softure-context-only-push
    - name: test-related
      skip: true
```

### The same checks in CI

A CI checkout has no upstream, so without help both bins answer "run everything" there. `--since <commit>` names
the base of the range instead of `@{push}`: `softure-context-only-push --since <commit>` compares `<commit>` with
`HEAD`, and `softure-merge-push-scope is-merge|is-full|related --since <commit> [-- <command>]` classifies the commits
of `<commit>..HEAD` against the main branch on `origin`. `--since=<commit>` works too. An unknown commit (a force push,
the all-zeros sha of a new branch) answers "not context-only" and `full`; without `--since` nothing changes.

Pass the head commit of the pull request's last run whose heavy jobs passed, not `github.event.before`: that push
may have been cancelled or failed, and skipping on top of it would skip untested code. Check out the pull request
head with full history, since the default `pull_request` checkout is GitHub's merge of the branch into the base:

```yaml
jobs:
  scope:
    runs-on: ubuntu-latest
    outputs:
      skip-tests: ${{ steps.scope.outputs.skip-tests }}
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.pull_request.head.sha }}
          fetch-depth: 0
      - id: scope
        env:
          GH_TOKEN: ${{ github.token }}
          BRANCH: ${{ github.head_ref }}
        run: |
          tested=$(gh run list --workflow ci.yml --branch "$BRANCH" --event pull_request --status success \
            --limit 1 --json headSha --jq '.[0].headSha // ""')
          skip=false
          if [ -n "$tested" ] && npx --yes -p @softure-ai/config@^0.1.7 softure-context-only-push --since "$tested"; then
            skip=true
          fi
          echo "skip-tests=$skip" >> "$GITHUB_OUTPUT"
  test:
    needs: scope
    if: needs.scope.outputs.skip-tests != 'true'
    # ...
```

A green run that skipped its tests counts as tested here on purpose: its code outside `context/` (or the main branch
it merged) is the code of a run that did test it. A workflow that also wants the merge speed runs
`softure-merge-push-scope is-merge --since "$tested"` the same way and, when it exits 0, replaces the full suite with
`softure-merge-push-scope related --since "$tested" -- <its related-test command>`.

Install the hooks from `prepare`, skipped when `CI` is set (lefthook 2 installs unconditionally, and a CI checkout
has no use for hooks):

```json
{ "scripts": { "prepare": "node -e \"process.exit(process.env.CI?0:1)\" || lefthook install" } }
```

To change a job, list a file of the app's own after the preset in `extends` and name the job there. lefthook merges
`extends` over the app's `lefthook.yml`, and a later file in `extends` over an earlier one, job by job (matched by
`name`), so the app's file wins and the jobs keep the preset's order. A job named in `lefthook.yml` itself does not
change what the preset sets: its `run` is ignored, and only a key the preset leaves out (such as `skip`) takes effect.

```yaml
# lefthook.yml
extends:
  - node_modules/@softure-ai/config/presets/lefthook.yml
  - lefthook.app.yml
```

A Next.js app generates its route types before the type check:

```yaml
# lefthook.app.yml
pre-commit:
  jobs:
    - name: typecheck
      run: npx next typegen && npx tsc --noEmit

pre-push:
  jobs:
    - name: typecheck
      run: npx next typegen && npx tsc --noEmit
```

An app that still has inline Polish copy outside `messages/` keeps the commit message check and skips the file checks
until the copy moves (a verbatim quote in Markdown needs no skip: mark it, see the language gate below):

```yaml
# lefthook.app.yml
pre-commit:
  jobs:
    - name: language
      skip: true

pre-push:
  jobs:
    - name: language
      skip: true
```

Run `npx lefthook dump` to see the hooks as lefthook merged them. Keep the second file out of `lefthook-local.yml`:
that is lefthook's file for one developer's own overrides, usually ignored by git.

## Language gate

```bash
npx softure-check-language <file>...             # these files
npx softure-check-language --all                 # every file git tracks
npx softure-check-language --commit-msg <file>   # a commit message
```

Code, comments, docs and commit messages are English (the rule `@softure-ai/skills` installs). Polish is allowed only
in a folder named `messages/` (user-facing copy) or `pl/` (Polish language data: word lists, test articles), and
lockfiles are skipped. A hit prints `path:line: reason` and the command exits with 1; wrong arguments exit with 2.
A diacritic always counts; a Polish word counts only on its own, not inside a path, slug or identifier, and Markdown
code spans are skipped.

During a merge (`MERGE_HEAD` present, so the pre-commit hook of a merge commit), a file hit counts only when its line
is in no parent's version of the file: text that came unchanged from the merged branch or from the branch itself was
checked where it was written, so Polish text already on the main branch no longer refuses every merge of it. A line
typed while resolving a conflict is new to every parent and still fails. When git cannot read a parent's version, the
file is checked in full. `--all` and `--commit-msg` check every line, as before.

A Markdown file can quote someone verbatim in their own language (the owner's words in a PRD or shape notes under
`context/`): mark the quote and the gate skips it, while the rest of the file stays checked. The markers are HTML
comments, so they do not show in the rendered page; they work on one line or around several lines, and a marker shown
in a code span is only text. An opening marker that is never closed is a hit on its line.

```markdown
The owner, verbatim: "<!-- language: pl -->...<!-- /language -->"

<!-- language: pl -->
> ...
<!-- /language -->
```

Owner fields are skipped too: the rule `@softure-ai/skills` installs (WORKFLOW §12.1.1) has them written in the owner's
`chatLanguage`, since the owner reads them in an aggregator without reading the roadmap. In Markdown these are the
indented `- <key>:` sub-items (`title`, `kind`, `why`, `what`, `steps`, `done`, `yes`, `no`, `later`, `refs`,
`origin`) of an entry under `## Install check

`npm ci` can exit 0 without an optional package the lockfile lists: npm treats a failed download or extract of an
optional dependency as non-fatal and logs it only at the `verbose` level. The usual victim is a native platform package
(esbuild's `@esbuild/linux-x64`, rollup's, swc's, lightningcss's), and the tool that needs it fails later with "could
not be found". `softure-check-install` reads `package-lock.json` (lockfileVersion 2 or 3) and, for every installed
package and the root, resolves each optional dependency the way npm places it (the nearest `node_modules/<name>`),
keeps the ones whose `os`, `cpu` and `libc` match this machine, and requires them on disk at the locked version.
Optional dependencies of a package that is not installed (`--omit=dev`, `--omit=optional`) are not required.

Exit code 0: nothing missing. 1: one line per missing package (`node_modules/@esbuild/linux-x64@0.25.12 (not
installed)`). 2: an argument, or no readable lockfile. Install once more when it fails:

```yaml
- name: Install
  run: |
    npm ci --no-audit --no-fund
    npx --no-install softure-check-install || { npm ci --no-audit --no-fund && npx --no-install softure-check-install; }
```

## Owner decisions and checks`, `## Before the next release` or a change's
`## Roadmap handoff`, with the lines indented deeper than their bullet, and the entry's own head line: its checkbox
(a ticked one with its `— done/declined/later: …` tail) or `- **Owner step:**` / `- **Owner check:**` line, which is
the entry's title. The same lines under any other heading and everything after a blank line stay checked.
In `context/state.json` the owner-field values of every owner queue are skipped (`owner_queue[]`, the entries waiting
for a release under `owner_queue_pending[]` and any later top-level `owner_queue*` array; `text`, the copied title,
included), in
`context/workflow.json` those of `routines.packageUpdates.hold[]` and `ownerSteps[]`; a file that does not parse is
checked in full.

Alert texts are skipped the same way: in `ops/grafana/rules.json` (at the root or inside an app's folder), the one place
`@softure-ai/observability` reads an app's alert rules from, the folder `title`, each rule's `title` and every value
under its `annotations` go into the alert mail the owner reads, so they may be in the owner's language. Uids, the
receiver, the group, queries, labels and the same texts in any other file stay checked.

```markdown
## Owner decisions and checks

- [ ] **VC-17** Create the directory reviewer account
  - why: <chatLanguage>
  - steps:
    1. <chatLanguage>
  - done: <chatLanguage>
```

The functions (`findPolishText`, `checkFiles`, `isExempt`, `getCommitMessageText`) are
exported from `@softure-ai/config/language` for an app's own tests.
