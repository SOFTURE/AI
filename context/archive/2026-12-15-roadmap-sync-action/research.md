# Research: roadmap-sync-action

## Findings
- The installer of `@softure-ai/skills` 0.45.2 (`scripts/install.mjs`, `SYNC_WORKFLOW_YAML`) prints the workflow for
  `cloudState: "action"`: on push to the main branch and on demand, concurrency group `roadmap-sync`,
  `npx softure-skills roadmap-sync --push` as `github-actions[bot]`, then a dispatch of the workflow that holds the
  `context-doctor` job (a `GITHUB_TOKEN` push starts no workflow). Here that job lives in `ci.yml`, so the printed
  dispatch would start the whole CI on master (a manual run runs every area).
- `wt-roadmap.py sync` without `--push` commits the sync onto the checked-out HEAD (fast-forward) and prints it;
  with `--push` it pushes `<sha>:refs/heads/<main>`, retrying six times.
- The doctor (`roadmap-sync-missing`) only looks for `softure-skills roadmap-sync` in a workflow file; in action mode a
  stale `context/state.json` is a note, not a failure (`check_state`). `ci_config.py` flags any workflow with a
  `context-doctor` job that does not run on every push to the main branch.
- master's ruleset (id 26678569) requires a pull request with 0 approvals and has no bypass actors:
  `GITHUB_TOKEN` cannot push there, but it can open and merge a pull request. `github-actions[bot]` already opens
  pull requests in this repository (quality and security reports, e.g. #1730, #1731).

## Options
1. The installer's workflow as is: every sync push is refused by the ruleset; needs an owner step (a bypass that
   `GITHUB_TOKEN` cannot be given directly, or a dropped rule).
2. The same workflow, landing the sync commit through a pull request the bot opens and squash-merges at once
   (chosen: no owner step, the ruleset stays, the master commit is still `docs(roadmap): sync after merge: ...` by
   `github-actions[bot]`).
3. A personal token secret for a direct push: a long-lived secret only the owner can create.

For the doctor dispatch: move the `context-doctor` job from `ci.yml` into its own `doctor.yml` (pull request, push to
master, on demand), the file name the installer uses by default, so the sync starts only the doctor.
