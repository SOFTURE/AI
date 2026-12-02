---
change_id: observability-rule-receiver-1599
---

# Research

## Facts

- `foundation/observability/src/node/grafana/rules-file.ts`: `ruleNotificationSettingsSchema` takes `group_by`,
  `group_wait`, `group_interval`, `repeat_interval` and refuses `receiver` ("the file's receiver notifies every rule;
  a rule cannot name its own receiver") and any other key. The file's `receiver` is required.
- `src/node/grafana/apply.ts`: `applyGrafanaResources` reads the folder, then one
  `GET /api/v1/provisioning/contact-points?name=<receiver>` and refuses when the name is not in the answer; then
  reads the group and dashboard, and only then writes. `buildRuleGroupBody` sets
  `notification_settings: { ...rule.notification_settings, receiver: rules.receiver }` on every rule.
- Grafana's simplified routing (`notification_settings` on a rule) takes the receiver per rule; the provisioning API
  accepts different receivers within one group. Grafana refuses a rule whose receiver does not exist.
- `describeNotificationOverrides` prints one step per rule with its own grouping or timings; the group step ends with
  `notifying "<file receiver>"`.
- `tests/fake-grafana.ts` answers the contact-point lookup by `name`; tests in `grafana-apply.test.ts` and
  `grafana-rules.test.ts` hold the refusal of a per-rule receiver.
- `@softure-ai/config`'s language gate checks the receiver values (they are names, not owner text); no change there.

## Options

1. A rule may set `notification_settings.receiver`; the file's `receiver` is the default. The apply checks every
   distinct name. Matches Grafana's own rule shape, works for any routing (not only by severity).
2. The file takes `receivers` (severity label value to contact point) with `receiver` as the default. Couples the
   package to a `severity` label convention and cannot express two critical routes (window vs. instant) without a
   second label value.

Recommendation: option 1.
