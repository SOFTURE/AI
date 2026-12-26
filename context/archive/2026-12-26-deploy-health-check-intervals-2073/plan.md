# Plan: deploy-health-check-intervals-2073

## Approach
- Worker (both check forms) and app: `interval: 30s`, `timeout: 5s`, `retries: 3`, `start_period: 30s`,
  `start_interval: 2s` (the app's in the Dockerfile `HEALTHCHECK` flags). Postgres: the same with `start_period: 60s`
  (the first boot runs initdb), `retries: 3` instead of 30.
- Template comments say why: fast while starting, rare afterwards (#2073).
- Tests first (red): `generate.test.ts` expects the new worker and Postgres check objects from the parsed compose file
  and the app's `HEALTHCHECK` line in the Dockerfile.
- e2e app regenerated; README (a short health-check paragraph with the Docker Engine 25 note, and the job worker
  paragraph); CHANGELOG `## 0.7.29` with what an existing app copies from a fresh `init`; version bump to 0.7.29 in
  the same PR with the deploy-cli-version defaults.

## Decisions (auto)
- D1 Interval 30 s, not 60 s: about a sixth of today's worker cost and a 15th of Postgres's, while a failed deploy
  still turns unhealthy within about two minutes (30 + 3 x 30 s) and Traefik drops a dead app within about 90 s.
- D2 Start period 30 s for app and worker: covers a normal start with 2 s probes; a slower start costs at most one
  interval more. Postgres 60 s keeps today's tolerance for initdb before failures count.
- D3 No change to the jobs heartbeat age limit (research).
- D4 Patch release 0.7.29: dependents allow `^0.7.0`.

## Phases
1. **Intervals**: red tests, templates, e2e app, README, CHANGELOG.
2. **Release**: image pins check, version bump, workflow defaults.

## Done when
- A fresh `init` writes the start and steady intervals (tests), the deploy e2e still waits as fast, the README names
  Docker Engine 25; deploy tests, repository tests, typecheck, lint, build and CI green; npm shows 0.7.29.

## Progress
- [x] Phase 1: red test in `generate.test.ts` (2 failed), templates (compose worker/Postgres, Dockerfile), e2e app
  regenerated, example app Dockerfile, ops README recipe, deploy README, CHANGELOG; deploy and repository tests green
  (2141 + 319 passed), typecheck and lint green.
- [x] Phase 2: `npm run image-pins -- --check` (every pin matches), version 0.7.29 and the deploy-cli-version defaults.
