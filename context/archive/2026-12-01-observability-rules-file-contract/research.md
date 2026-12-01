# Research: observability-rules-file-contract

## Findings
- `foundation/observability/src/cli/run.ts`: `grafana apply` requires `--rules <file>` (usage error without it) and
  reads the file through an injectable `readTextFile`; parsing is `parseGrafanaRulesFile` in
  `src/node/grafana/rules-file.ts`, which returns `{ isValid, value | problems }`.
- The rules file carries `folder: { uid, title }`; `grafana apply` creates that folder and puts the group in it. The
  folder UID is therefore the one thing a reader needs to find an app's rules in Grafana.
- README section "Grafana alert rules and dashboards" uses `ops/grafana/rules.json` in every example and the folder
  `shop-alerts`; nothing calls the path or the UID a convention.
- Issue evidence: six apps, rules at `ops/grafana/rules.json`, `grafana/alert-rules.json`,
  `grafana/pl/alert-rules.json` (two), YAML under `server/grafana/pl/`, and none; every Grafana folder UID is the
  app's kebab-case name.
- `context/state.json` is written by `@softure-ai/skills` scripts (`context_state.py`), not by this repository's
  packages; a new block there is a SOFTURE/SKILLS change.

## Options
1. Doctor check in `@softure-ai/skills`: other repository, and the doctor knows nothing about observability.
2. A check in this package's CLI (`grafana check`), offline, plus a default `--rules` path: the package that owns the
   file format owns its location. Chosen.
