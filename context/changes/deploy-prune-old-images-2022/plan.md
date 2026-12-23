# Plan: deploy-prune-old-images-2022

## Approach
- `clean_up_images` keeps the live tag and one previous tag: `rollback_tag` when set and not the live tag, else the
  newest release folder other than the live tag. `kept_releases` no longer keeps image tags; `releases.keep` and
  `cleanup --keep` bound only the release folders. Images a container uses keep staying. Deploy, `maintain` and
  `cleanup` share it.
- The helper image's RUN line ends with `# $TOOLS_REPOSITORY` (`softure-deploy-tools-<name>`, a name of lower-case
  letters, digits and `-`). The `build-cache` step first prunes this app's helper build records by
  `description~=softure-deploy-tools-<name>$` (no age limit: a record the live helper image uses is not reclaimable),
  then, as before, the host's cache unused for 24 h. A failure of the app's own prune (an older Docker without the
  filter) is named in the step's detail and does not fail the run.
- New last image step `images-prune`: `reclaimed about <bytes> bytes (<human>)` summing the removed tags of `images` and
  `tools-images` and what the two prunes report (`would reclaim about <bytes> bytes of tags` in a dry run). Its
  name joins `BUILT_IN_STEP_NAMES`; the schema is regenerated.
- Tests in `tests/server-files.test.ts`: existing expectations follow the new retention and step lines; new: two apps'
  deploy.sh on one host (each removes only its own tags and prunes only its own build mark), a rollback deploy keeps
  the previous tag so the next rollback needs no pull, a redeploy of the live tag keeps the previous release's tag, a
  deploy that fails at the health check or at a post-up hook issues no `image rm` and no prune, `maintain` prints
  `step|images-prune|ok|…` with the reclaimed space.
- README (Server cleanup, deploy steps), header comments of the template, CHANGELOG `## 0.7.27`, e2e app regenerated,
  version bump in the same PR with the deploy-cli-version defaults (release memory).

## Decisions (auto)
- D1 Image tags follow "live + one previous" always, without a new setting: the owner's rule in the issue; a rollback to
  an older tag pulls it, as every deploy does.
- D2 Base-image and `COPY` cache records cannot be attributed to one app; they stay with the existing host-wide 24 h
  prune, unchanged (not widened). Only the marked helper build records are pruned without an age limit.
- D3 Version: minor or patch per the dependents' ranges (checked at release time).

## Phases
1. **Retention and prune**: template, schema names, tests first (red), then the script; e2e app; README, CHANGELOG.
2. **Release**: image pins check, version bump, workflow defaults.

## Done when
- Deploy package tests and the repository tests green, typecheck, lint, build green, CI green, npm shows the release.

## Progress
