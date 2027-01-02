# Plan: codeql-advanced-setup

## Approach
- `scripts/ci/changed-files.mjs`: the changed-file listing that `affected.mjs` does today (a pull request's files, the
  compare of a push to master; a manual or scheduled run, a cut-short list or any failure lists nothing and reaches
  everything), moved out so a second script can use it. `affected.mjs` imports it; its behaviour does not change.
- `scripts/ci/codeql-languages.mjs`: `getCodeqlLanguages(changed)` returns the languages to analyse:
  - everything for a run that reaches everything, and when `codeql.yml` or the CodeQL scripts change;
  - `javascript-typescript` when a JS/TS source (`.js .mjs .cjs .jsx .ts .mts .cts .tsx .vue .html .htm`) outside
    `context/` and `docs/` changes;
  - `python` when a `*.py` file changes;
  - `actions` when a file under `.github/` or any `action.yml` / `action.yaml` changes.
  The CLI writes `languages=<JSON array>` to `GITHUB_OUTPUT`.
- `.github/workflows/codeql.yml` (name `CodeQL`): pull requests, pushes to master, Mondays 04:23 UTC, on demand.
  `changes` job (`ubuntu-slim`, sparse checkout of `scripts/`, `pull-requests: read`) then `analyze` (matrix over
  the languages, `ubuntu-latest`, `github/codeql-action` init + analyze pinned to v4.39.7, `build-mode: none`, category
  `/language:<language>`, `security-events: write`), skipped when the list is empty. Every job behind
  `vars.CODEQL_ADVANCED_SETUP == 'true'` so nothing runs (and nothing turns red) until the owner has turned default
  setup off. `concurrency` cancels a superseded pull request run; a master push keeps one run per commit.
- `tests/repo/codeql-workflow.test.ts`: the language rules and the workflow's shape.

## Decisions (auto)
- D1 "Code" for JS/TS means JS/TS sources by extension, not "anything but context, docs and Markdown": release bumps
  (manifests, changelog, lockfile) hold nothing CodeQL analyses; 486 instead of 673 minutes a week; the weekly full
  scan still reads every file.
- D2 Gate by a repository variable, not by reading the default setup's state: the workflow token cannot read it
  (Administration permission), and an advanced upload while default setup is on fails the run.
- D3 Weekly full scan Mondays 04:23 UTC: away from the full hour and from `macos.yml` (Mon 06:00).
- D4 No `paths` filter on the workflow: the `changes` job decides, so a dispatch and the schedule always run
  everything and the rules live in one tested script.

## Phase 1: the language rules
- Red: `tests/repo/codeql-workflow.test.ts` fails before `codeql-languages.mjs` exists.
- `changed-files.mjs` extracted; `tests/repo/ci-affected.test.ts` stays green unchanged.
- Done when: the new tests, `ci-affected.test.ts`, typecheck and ESLint pass.

## Phase 2: the workflow
- Done when: the workflow-shape tests, `pinned-actions.test.ts`, `ci-workflows.test.ts` and actionlint pass.

## Phase 3: switch-over (after the merge)
- Owner step (COCKPIT inbox, via `## Roadmap handoff`): turn default setup off, set `CODEQL_ADVANCED_SETUP=true`,
  dispatch `codeql.yml` on master.
- Verified by the thread, not left to the owner: `code-scanning/default-setup` is `not-configured`, the dispatched run
  analyses all three languages green, the next pull request's run analyses only what it changed.

## Risks and rollback
- A skipped language on a pull request means that language is not analysed before the merge: only when none of its
  files changed, so nothing new can appear; the weekly full scan picks up new queries.
- Rollback: set the variable to anything but `true` and turn default setup back on; or revert the PR.

## Progress
- [x] Phase 1 (70d28d4): `scripts/ci/changed-files.mjs` (the listing moved out of `affected.mjs`, whose 35 tests pass
  unchanged), `scripts/ci/codeql-languages.mjs`, `tests/repo/codeql-workflow.test.ts` (19 tests: every extension,
  context/docs/Markdown/manifests/lockfile, Python, Actions, fixed order, self paths, listing of a pull request and a
  push, schedule/first push/cut-short/failure reach everything). Local run against SOFTURE/AI: push 7a95385...500ce46
  (roadmap sync) `languages=[]`; PR #2197 (context only) `languages=[]`; a dispatch all three.
- [x] Phase 2 (818d274): `.github/workflows/codeql.yml`; workflow-shape tests, `pinned-actions.test.ts`,
  `ci-workflows.test.ts`, the whole `tests/repo` (1,119 passed), typecheck, ESLint and actionlint 1.7.12 clean.
- Phase 3 is the owner's switch-over (handoff `Owner step`); the thread verifies it after the owner's answer:
  `code-scanning/default-setup` `not-configured`, the dispatched run green on all three languages, the next pull
  request analysing only what it changed.
- Minutes a week (CodeQL): before 1,067 (159 runs, 2026-12-26 to 2027-01-02, default setup, `research.md`); after,
  replayed on the same runs, about 502 + about 8 for the weekly full scan = about 510 (about 557 saved, 52 %). The
  first weekly `ci-usage` report after the switch confirms it.
