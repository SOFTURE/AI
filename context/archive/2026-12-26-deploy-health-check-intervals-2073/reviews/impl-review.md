# Implementation review: deploy-health-check-intervals-2073

## Findings
- F1 (Checked) init's compose file: the worker (both check forms) and Postgres carry `interval: 30s`,
  `start_period` (30 s, Postgres 60 s) and `start_interval: 2s`; Postgres `retries` is 3. The app's `HEALTHCHECK` in
  `templates/Dockerfile.tmpl` has the same flags. A new test parses the generated compose file and reads the
  Dockerfile line; it failed before the template change (red) and passes after.
- F2 (Checked) Docker semantics on a real daemon (Docker 29.10, Compose 5.8): `up --wait` returned in 7 s for a
  service ready after 4 s with a 60 s interval, no probe after healthy within 12 s; a Dockerfile with
  `--start-interval=2s` builds and the image carries `StartInterval` 2 s.
- F3 (Checked) The e2e app is regenerated (`npm run e2e-app`); the example app's Dockerfile (built by the deploy e2e)
  uses the same flags, so the e2e waits with 2 s probes instead of 5 s.
- F4 (Checked) The `@softure-ai/ops` README's recipe follows the template; README and CHANGELOG name Docker Engine 25
  and what an existing app copies. A private app name in the example Dockerfile's comment became "an adopting app".
- F5 (Checked) `npm run image-pins -- --check`: every pin matches. Version 0.7.29 (patch: dependents allow `^0.7.0`)
  with the three deploy-cli-version defaults; the lockfile changes only the version line.
- F6 (Suggestion, not taken) A setting for the intervals: none asked; an app can edit its own compose file.

## Verdict
Approved.
