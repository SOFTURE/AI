# Plan: deploy-cleans-images-after-release

## Approach
- deploy.sh.tmpl: `clean_up` = `releases` step + `clean_up_images`; `clean_up_images` holds the `images`,
  `tools-images`, `dangling` and `build-cache` steps unchanged.
- The deploy, after `run_hooks hooks-post-up`: `commit=yes`, `verb=removed`, `clean_up_images`, then `disk-after`
  (`describe_disk`). `kept_releases` comes from the settings step's `plan_releases`.
- A failure inside the cleanup fails the release at that step (`fail`), the tag already recorded, nothing rolled back.
- Header comment, README ("Server cleanup", the deploy's steps), CHANGELOG 0.7.17 (behaviour change: a deploy now
  removes images), version bump with `npm run release:version -- deploy patch`; the e2e app's generated deploy.sh is
  regenerated if a test compares it.

## Phases
1. **Template and tests, test-first** (`tests/server-files.test.ts`): a deploy with `releases.keep: 2` over tags v1..v4
   removes v1, v2 and the extra tag, keeps v3 and v4 (exactly two app tags and two worker tags stay); a deploy never
   removes the previous tag even when it is older than the kept folders; a deploy never touches another project's
   image; a dry `cleanup` after a deploy lists nothing more for images; the step list of a plain deploy ends with the
   cleanup and `disk-after`; a failing `docker image ls` fails the release at `images` with the tag recorded.
2. **Docs and version.** Header, README, CHANGELOG, version 0.7.17.

## Done when
- The new tests fail without the template change and pass with it; deploy suite, typecheck, ESLint, language gate and
  the pull request's CI (macOS workflow included) are green.

## Progress
- [x] 1 Template and tests (01b8a4d): 5 new tests in `tests/server-files.test.ts` (two tags kept with keep 2, cleanup after switch and post-up with disk-after, rollback redeploy keeps its rollback tag, another project untouched, listing failure fails at `images` with the tag recorded); the 4 deploy tests fail without the template change (run before it); deploy suite 1024 green; e2e app regenerated
- [x] 2 Docs and version (a4f87aa): header, README (output, Server cleanup), CHANGELOG 0.7.17, `release:version -- deploy patch`; `generate.test.ts` header line updated; typecheck and lint green

## Decisions (auto)
- After the post-up hooks rather than after the workflow's HTTP verify: verify runs in another job and cannot reach
  the forced command again without a second SSH step in the reusable workflow; the tags removed are older than the
  rollback target, so a failed verify still rolls back without a pull.
- Reuse `releases.keep` for the tags (no new setting): an app with heavy images sets 2, as the README already advises.
- Patch bump (0.7.17), not minor: no input, schema or API changes, and a minor would push `backup` and `agent-ready` to widen their `^0.7.0` ranges and release too (checked: `release:version deploy minor` refuses).
