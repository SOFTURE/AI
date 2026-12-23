# Research: deploy-prune-old-images-2022

## Findings
- `templates/docker/server/deploy.sh.tmpl` (master 7c06af0): `clean_up_images` keeps `$TAG`, `$rollback_tag` (TAG of
  `.env.prod.prev`) and every tag with a kept release folder (`kept_releases`, the newest `releases.keep`, default 5).
  A deploy runs it after `compose up --detach --wait` (the health check) and the post-up hooks; `maintain` and
  `cleanup` run it after the `releases` step. With the default keep of 5 a host holds five tags per app: the state the
  issue reports.
- Every failure before the end of a deploy calls `fail`, which exits before `clean_up_images`; a failed deploy
  removes nothing already. Covered only indirectly by the existing tests.
- A rollback is a redeploy of an older tag, which pulls first (`pull` step). Only the previous tag must be local for
  an instant rollback; older ones are pulled from the registry.
- On a redeploy of the live tag `.env.prod.prev` holds the same tag, so `rollback_tag` alone would leave no previous
  tag; the newest release folder other than the live tag is the previous release then.
- Build cache: the only thing `deploy.sh` builds on the server is the helper image (`ensure_tools_image`, `docker
  build -` with a Dockerfile on stdin). The app image is pulled, never built on the host. BuildKit cache records carry
  a description; an exec record's is `mount / from exec /bin/sh -c <RUN line>`. Checked here with Docker 29.10 /
  buildx 0.39: two builds whose RUN lines end with `# softure-deploy-tools-app1` and `# softure-deploy-tools-app2`,
  then `docker builder prune --force --filter 'description~=softure-deploy-tools-app1$'` removed only app1's record
  (once its image was gone; a record an image still uses is not reclaimable), and `...-app$` did not match `app.x` or
  `app2`. A filter value with a space is refused by the filter parser.
- Not attributable to one app: the records of the base images (`pulled from docker.io/library/postgres@…`,
  `node@…`) and of the `COPY --from=node` lines. They are identical for every app on the host and shared. They stay
  with the existing host-wide `build-cache` step (unused for 24 h), which this change neither widens nor narrows.
- `docker builder prune` prints `Total reclaimed space: <size>` with go-units decimal sizes (`B`, `kB`, `MB`, `GB`,
  `TB`); `read_reclaimed` already extracts it.
- Step names are reserved for hooks in `src/verify/schema.ts` (`BUILT_IN_STEP_NAMES`), which `schema/deploy.schema.json`
  is generated from (`npm run schema -w @softure-ai/deploy`). The e2e app under `tools/deploy/e2e/app` is generated
  (`npm run e2e-app`) and a repository test compares it.
