# Plan: example-next-16-5-2

## Phases

1. `examples/next-app/package.json`: `next` 16.5.2, `@opennextjs/cloudflare` `^1.21.1`; refresh its lockfile with
   `npm install --package-lock-only`.
2. Evidence: a fresh lockfile of the example resolves (no `ERESOLVE`); `npm run e2e:deploy-init` locally; gates.
3. PR with `Closes #1808`, CI green, READY to the coordinator, merge on its go.

## Decisions (auto)

- Option 1 of research.md: the adapter raised its floor for the Next it supports, and the root already asks
  `^16.5.1`; pinning the adapter back only postpones the same failure.
- The pre-existing `ws` advisory under `wrangler` (3 high in the example's `npm audit`, the same before this change)
  stays with the Dependabot security group; out of this change's scope.

## Progress

- [x] p1 package.json and lockfile: `next` 16.5.2, `@opennextjs/cloudflare` 1.21.1
- [x] p2 a fresh example lockfile resolves (`npm install --package-lock-only` exit 0, no `ERESOLVE`); local
  `npm run e2e:deploy-init` passes staging, the fresh lockfile, `init`, `docker compose config` and `bash -n deploy.sh`;
  the image build needs a Docker daemon and runs in the PR's `deploy init image` job
- [x] p3 PR, CI, merge — #1809 (Closes #1808), merged on the coordinator's go
