# Research: deploy-health-check-intervals-2073

## Findings
- `tools/deploy/templates/docker/prod/docker-compose.yml.tmpl` (master 3e6d9c3, deploy 0.7.28): the worker check
  (`node worker.mjs --health`, or `node -e "process.kill(1, 0)"` for jobs older than 0.1.3) has `interval: 10s`,
  `timeout: 5s`, `retries: 3`, `start_period: 10s`; Postgres `pg_isready` through `CMD-SHELL` has `interval: 2s`,
  `retries: 30` and no start period. The app's check is the image's `HEALTHCHECK` in `templates/Dockerfile.tmpl`:
  `--interval=15s --start-period=20s`. The worker image (`worker.Dockerfile.tmpl`) has `HEALTHCHECK NONE`.
- Docker's scheduler (moby `daemon/health.go`, `monitor` / `getInterval`): inside `start_period` the probe runs every
  `start_interval` only while the status is `starting`; once a probe passes, the next one waits `interval`, even
  inside the start period. Past the start period it is always `interval`. So a long start period does not keep fast
  probes after the container is healthy.
- Checked here (Docker 29.10, Compose 5.8): a service with `interval: 60s`, `start_period: 60s`, `start_interval: 2s`,
  ready after 4 s, made `docker compose up --wait` return in 7 s; the probes ran at 4 s and 6 s after start and none in
  the next 12 s.
- `start_interval` (compose) and `HEALTHCHECK --start-interval` need Docker Engine 25 (API 1.44). An older engine
  ignores it, so the first probe comes one `interval` after the start: `up --wait` gets slower, nothing breaks.
- Traefik's Docker provider routes only to a healthy container; the app is healthy as fast as today with a 2 s start
  interval. With 30 s an app that stops answering leaves the routes after about 90 s instead of 45 s.
- The jobs heartbeat (`modules/jobs/src/worker/health.ts`): the check passes while the loop touched its file within
  five poll intervals, at least 30 s. That limit is about how long the loop may go without a round, not about how often
  Docker asks, so a longer check interval needs no change there.
- `deploy.sh` waits with `compose up --detach --wait` (no `--wait-timeout`); a failing service ends the wait when it
  turns unhealthy: `start_period` + `retries` x `interval` after the start.
- Dependents' ranges: `agent-ready` and `backup` allow `^0.7.0`, so the release is a patch (0.7.29).
- The e2e app (`tools/deploy/e2e/app`) is init's output, regenerated with `npm run e2e-app -w @softure-ai/deploy`.
