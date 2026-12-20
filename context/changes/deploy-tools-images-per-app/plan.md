# Plan: deploy-tools-images-per-app

## Approach
- Template: `TOOLS_REPOSITORY="softure-deploy-tools-{{name}}"`, set before `TOOLS_IMAGE`, and
  `TOOLS_IMAGE="$TOOLS_REPOSITORY:{{cliVersion}}[-pg{{postgresVersion}}]"`. `tools-images` keeps using
  `select_tags "$TOOLS_REPOSITORY"`, which now lists only this app's tools images.
- `run_in_tools`: when `docker run` exits 125 (and the call does not hand over stdin), print one line to stderr,
  `ensure_tools_image` (builds the image when missing) and run once more; its status is the call's.
- Header comment, README (helper image, `tools-images`), CHANGELOG with the migration note, e2e app regenerated.

## Decisions (auto)
- D1 Per-app repository name over a label (research, option 1): one listing path, and two apps on the same CLI version no
  longer share one image either.
- D2 The legacy shared `softure-deploy-tools:*` tags are never removed by the new script: they may belong to an app not
  yet bumped. The CHANGELOG tells the owner to remove them by hand once every app on the host runs this version.
- D3 No retry for a `--stdin` call (a restore's dump piped in): its input may be partly read and cannot be replayed;
  the per-app name already removes the cause, and such a call is run by hand, not by the nightly cron.
- D4 Patch release 0.7.18: no API change, the generated files change; other packages pin the CLI by version.

## Phases
1. **Tests first** (`tools/deploy/tests/server-files.test.ts`): the stub keys on `softure-deploy-tools*`; the cleanup
   host holds this app's tools tags, another app's (`softure-deploy-tools-other-app:9.9.8`) and a legacy shared tag;
   only this app's old tags go, the others are never listed; a `docker run` of the tools image that exits 125 once
   (its image removed) is followed by a build and a second run, and maintain ends `result|ok`; expected image names
   updated. Red before the fix.
2. **Fix**: template, e2e app, README, CHANGELOG, version and the reusable workflows' `deploy-cli-version` defaults.

## Done when
- New tests red before, green after; deploy suite, repo tests touching deploy, typecheck, lint (with the language gate)
  and build green; CI green; released on npm.

## Progress
- [x] Phase 1: tests first. 18 tests red before the fix (server-files 14, init-cli 3, generate 1), among them the new
  retry test and the other-app and legacy tools images in the cleanup host.
- [x] Phase 2: template, e2e app, README, CHANGELOG (migration note), deploy 0.7.18 and the workflows' CLI defaults;
  `npm run image-pins -- --check` found newer digests of the same tags, refreshed and listed in the CHANGELOG.
- Gates: `npm run typecheck` exit 0; `npm run lint` (ESLint + language gate) exit 0; `npx vitest run tools/deploy
  tests/repo/deploy-workflows.test.ts tests/repo/deploy-cloudflare-action.test.ts` 59 files, 1374 passed; `npm run
  build` exit 0.
