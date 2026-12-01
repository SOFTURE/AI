---
change_id: observability-rules-file-contract
title: "observability: one documented place for an app's alert rules file (issue #1589)"
status: archived
roadmap_item: null
issue: 1589
branch: claude/project-thread-od4uup
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
An app's Grafana alert rules file has one place, `ops/grafana/rules.json`, and its folder UID is the app's kebab-case
name. Both are a contract an app can check in CI, so a reader (an aggregator that shows each app's health from its
rules) finds every app's rules. Issue #1589 (`enhancement`, `documentation`, observability).

## Context
observability 0.8.8 documents `ops/grafana/rules.json` only as an example path of `grafana apply --rules`; adopting
apps keep the file in five different places, and one keeps none. Every app's rules are applied in a Grafana folder
whose UID is the app's kebab-case name, but the README does not say so (its example folder is `shop-alerts`).

## Scope
- `grafana apply`: `--rules` defaults to `ops/grafana/rules.json`.
- New offline `grafana check [--rules <file>] [--app <name>]`: fails when the rules file is missing at the path,
  invalid, or its folder UID is not the app's kebab-case name (the app name from `--app`, else `package.json` `name`
  without its scope). No Grafana call, no variables: it runs in an app's CI.
- `/node` exports `GRAFANA_RULES_PATH` and `toGrafanaFolderUid(appName)`.
- README: the location and folder UID contract, the check, the example folder renamed to the convention. CHANGELOG
  `Unreleased`.
- Out of scope: an `observability` block in `context/state.json` (proposal 3, optional): that file is written by
  `@softure-ai/skills`, another repository; the folder UID convention lets a reader find the rules without it.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap, its evidence and the fix.
- Archived 2026-12-01: the rules file location and folder UID convention ship in observability with `grafana check`,
  tests, README and CHANGELOG `Unreleased`.

## Done
An app's Grafana alert rules live at `ops/grafana/rules.json` in a folder whose UID is the app's kebab-case name.
`grafana apply` reads that path by default; `grafana check [--rules] [--app]` checks the file and its folder UID
without Grafana, for an app's CI. `/node` exports `GRAFANA_RULES_PATH` and `toGrafanaFolderUid`. Released in the next
observability patch.
