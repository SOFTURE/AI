# Research: deploy-tools-images-per-app

## Findings
- `TOOLS_IMAGE` is set in the template from `{{cliVersion}}` and `{{postgresVersion}}` only; nothing app-specific.
  `TOOLS_REPOSITORY=softure-deploy-tools` is passed to `select_tags`, which lists `docker image ls <repo>` and drops
  every tag but the given ones (`clean_up_images`, step `tools-images`). It runs at `cleanup`, `maintain` and, since
  0.7.17, after every release, so any app's run removes every other app's tools image of another CLI version.
- `ensure_tools_image` builds when `docker image inspect` misses; `run_in_tools` calls it, then `docker run`. Between
  the two another app's cleanup can remove the image; `docker run` then tries a pull of a local-only name and exits 125.
- The app name (`{{name}}`, `init --name`) is the compose project and the server folder name, validated as
  `^[a-z][a-z0-9-]{0,39}$`, so `softure-deploy-tools-<name>` is a valid Docker repository name and unique per app on a
  host (two apps with one name already clash on the compose project).
- `docker run` exits 125 when the daemon cannot create or start the container (missing image, failed pull, bad
  option); 126/127 for the command; anything else is the command's own status.
- Tests: `tools/deploy/tests/server-files.test.ts` runs the rendered `deploy.sh` against a docker stub; the stub keys
  the tools image on `softure-deploy-tools:*`. `tools/deploy/e2e/app/` is the committed init output
  (`npm run e2e-app -w @softure-ai/deploy`), checked by `tests/e2e-scripts.test.ts`.

## Options
1. Per-app repository name `softure-deploy-tools-<name>` (chosen): cleanup lists only that repository, no new Docker
   feature, visible in `docker image ls`.
2. A label `softure-deploy.app=<name>` on the shared repository and a label filter in the cleanup: needs a second listing
   path and still shares the tag namespace (two apps on one CLI version would share one image again).
