# Research: codeql-advanced-setup

## Sources
- `GET repos/SOFTURE/AI/code-scanning/default-setup` (2027-01-02 09:03 UTC): `state: configured`, languages
  `actions`, `javascript-typescript`, `python`, query suite `default`, threat model `remote`, schedule `weekly`,
  standard runners.
- The runs of the default setup's dynamic workflow (`dynamic/github-code-scanning/codeql`, id 373029871) created
  2026-12-26 to 2027-01-02 09:02 UTC: 159 runs (85 pull request, 74 push to master), each run's jobs, and the files of
  each run's change (a pull request's files; a master push against its first parent).
- The GitHub REST description (`github/rest-api-description`) and "Permissions required for GitHub Apps": reading the
  default setup needs the **Administration** repository permission, which a workflow's `GITHUB_TOKEN` can never have.
- The repository ruleset `master` (id 26678569): deletion, non-fast-forward and pull request rules only; no required
  status checks and no code scanning merge rule, so a skipped analysis blocks nothing.
- `github/codeql-action` tags: latest `v4.39.7` = `536ab0cf61cdc964bbc218ac93b5274e7c297b2c`.

## Minutes before (billed: each job rounded up to a whole minute)

| Language job | Runs | Minutes |
| --- | --- | --- |
| `Analyze (javascript-typescript)` | 159 | 729 |
| `Analyze (python)` | 159 | 179 |
| `Analyze (actions)` | 159 | 159 |
| **Total** | 159 runs | **1,067** |

Every run analyses all three languages, whatever the change: a Markdown-only pull request costs the same ~7 minutes as a
code change. The roadmap's figure (773 minutes, 113 runs) is the week of the #2187 report; this week had more
changes, not longer runs.

## What the change reaches (same 159 runs, replayed against the rules of the plan)

- JavaScript/TypeScript runs when a JS/TS source changes (`.js .mjs .cjs .jsx .ts .mts .cts .tsx .vue .html .htm`)
  outside `context/` and `docs/`: 486 minutes. With "anything but `context/`, `docs/` and Markdown" instead it is 673:
  release version bumps (`package.json`, `CHANGELOG.md`, the lockfile) are most of the difference, and CodeQL finds
  nothing new in a version number; the weekly full scan covers manifests anyway.
- Python (`*.py`, three scripts in `tools/marketing-kit/scripts/`): 0 of 159 runs.
- Actions (`.github/**`, any `action.yml`/`action.yaml`): 16 minutes.
- 51 of 159 runs reach no language at all (context, docs, Markdown, manifests only).
- After: about 502 minutes plus one weekly full scan (about 8) = **about 510 minutes a week, about 557 saved (52 %)**.

## Default setup and advanced setup together

GitHub refuses to process an advanced-setup CodeQL upload while default setup is on for the repository (the analyze
step fails: "CodeQL analyses from advanced configurations cannot be processed when the default setup is enabled").
The workflow cannot see the default setup's state itself (Administration permission), so the switch is gated by a
repository variable the owner sets right after turning default setup off:

1. Merge `codeql.yml` with every job behind `vars.CODEQL_ADVANCED_SETUP == 'true'`: the variable is unset, the jobs
   are skipped (not red), default setup keeps scanning every pull request and push. No gap, no red master.
2. Owner, in one sitting: turn default setup off (Settings → Code security → CodeQL analysis → Disable), set the
   Actions variable `CODEQL_ADVANCED_SETUP` = `true`, run `codeql.yml` once (Actions → CodeQL → Run workflow, master):
   a full scan of all three languages. The only window without a scanner is the minute between the two settings; the
   full run closes it.
3. The thread then checks the first runs (the dispatch and the next pull request) and that
   `code-scanning/default-setup` says `not-configured`.

Setting the variable first would turn every run red (uploads refused), so the order matters and goes into the owner
step. This session cannot read or write Actions variables (the proxy refuses that API path).

## Categories
Advanced setup uploads with category `/language:<language>` (the starter workflow's category, which default setup
uses too), so the open alerts stay the same alerts after the switch. This session cannot list analyses or alerts
(HTTP 403), so the thread checks after the switch that no alert was duplicated or closed and reopened.
