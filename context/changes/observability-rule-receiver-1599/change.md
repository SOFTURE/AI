---
change_id: observability-rule-receiver-1599
title: "observability: a rule in the rules file may name its own contact point (issue #1599)"
status: in_progress
roadmap_item: null
issue: 1599
branch: claude/project-thread-42tsh8
created: 2026-12-02
updated: 2026-12-02
---

## Intent

Close [issue #1599](https://github.com/SOFTURE/AI/issues/1599): `ops/grafana/rules.json` has one `receiver` for the
whole file and a rule's `notification_settings` may not name its own, so an app whose rules notify different contact
points (critical mail, critical mail without RESOLVED, warnings shown in Grafana only) cannot keep them in the file;
`grafana apply` would route every rule to the file's contact point.

## Context

Labels: `enhancement`, `observability`. Package: `foundation/observability` 0.8.9 (on npm).

## Scope

- Rules file schema: a rule's `notification_settings` may set `receiver` (a contact point name); the file's `receiver`
  stays required and is the default for every rule that sets none.
- `grafana apply` checks that every contact point the file names exists (the file's and the rules' own) and refuses,
  naming each missing one, before it writes anything; the `PUT` body keeps a rule's own receiver.
- The apply steps name every rule that notifies another contact point than the file's.
- README and CHANGELOG (`## Unreleased`).

## Constraints

- Notification policies stay untouched; contact points are never created.
- A rules file whose rules name no receiver produces exactly the same requests, `PUT` body and steps as before.

## Notes

- Framing: skipped. The issue names the gap, the code path and two fixes; nothing about the problem is in doubt.
