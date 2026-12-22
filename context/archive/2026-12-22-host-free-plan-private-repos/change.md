---
change_id: host-free-plan-private-repos
title: "host: app add stops early on a private repository without Environments and can write repository secrets"
status: archived
roadmap_item: null
issue: 1954
branch: claude/project-thread-qfew7l
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`softure-host app add` keeps an app's deploy secrets in the GitHub Environment `production`. GitHub offers
Environments in a private repository only from GitHub Pro / Team up, so an adopting app in a private repository of a
free account cannot be onboarded, and neither the README nor `--check` says so (#1954).

## Context
- `prepareEnvironment` (`src/cli/github-step.ts`) reads the Environment, creates it with `PUT
  repos/{repo}/environments/production` and adds the `v*` tag policy; secrets are set with `gh secret set --env`.
- The release workflow from `softure-deploy init` (`tools/deploy/examples/deploy.yml`) declares `environment:
  production`; a job's secrets are the environment's over the repository's, so repository secrets reach it too.

## Scope
- README: the plan is a prerequisite; the repository-secrets mode is documented with what it loses.
- `app add` (and `--check`): when `production` does not exist, read the repository's visibility and, for a private
  one, its owner's plan; on the free plan stop before any change with a message that names the three ways out.
  A plan the operator cannot read is a note, and the run goes on.
- `--repository-secrets`: no Environment, no tag policy; secrets are listed and written as repository secrets.
- CHANGELOG, version 0.3.0.
- Out of scope: changing `@softure-ai/deploy`'s workflow templates.

## Decisions (auto)
- Detect the plan from the API (`GET /user` for the signed-in owner, `GET /orgs/{org}` for an organisation) instead
  of trying the `PUT` and reading the error: `--check` must stay read-only, and the error text of that call is not
  documented.
- Only the plan name `free` stops the run; any plan that cannot be read (another user's account, an organisation the
  operator does not own) is a note, so a paid account is never refused on a guess.
- Implement the optional repository-secrets mode as a flag: the rest of `app add` (server, key, Cloudflare) is useful
  to a free private repository too.
- Minor (0.3.0): no workspace package depends on `@softure-ai/host`.

## Notes
- research skipped: the GitHub step is two files (`src/github/gh.ts`, `src/cli/github-step.ts`) read in full while
  writing this change; GitHub's plan limit is quoted in the issue with its docs link.
- frame skipped: the issue names the problem and the wanted outcome.
