---
change_id: observability-rule-receiver-1599
status: in_progress
---

# Plan: a rule may name its own contact point (issue #1599)

Input: change.md, research.md. Complexity: small (one package, docs).

## Phase 1: schema, contact point check, body and steps (TDD)

Files: `foundation/observability/src/node/grafana/rules-file.ts`, `src/node/grafana/apply.ts`,
`tests/grafana-rules.test.ts`, `tests/grafana-apply.test.ts`.

- Red tests first: the schema accepts `notification_settings.receiver` (non-empty) and still refuses an unknown key;
  the `PUT` body keeps a rule's receiver and gives the file's to the others; the apply refuses, without writing, when
  a rule's contact point is missing and names every missing one; the steps name each rule with its own receiver; a
  file without rule receivers keeps its requests, body and steps (existing tests).
- Schema: `receiver: z.string().min(1).optional()` in the rule settings; `RuleNotificationSettings` and
  `RULE_NOTIFICATION_KEYS` gain `receiver`; the unknown-key message lists it.
- Apply: the distinct contact point names (file's first, then the rules' in file order) are each looked up with the
  existing `GET ...contact-points?name=`; every missing one is collected and the apply refuses with one problem
  (one name: the current message; several: `contact points "a", "b" do not exist ...`).
- `buildRuleGroupBody`: `receiver: rule.notification_settings?.receiver ?? rules.receiver`.
- Steps: `describeNotificationOverrides` puts `notifies "<name>"` first in a rule's line when its receiver differs
  from the file's.

## Phase 2: docs

observability README (apply bullets, rules file section) and `CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- Option 1 of the research: per-rule receiver, file receiver as the default; no severity map.
- A rule that names the file's own receiver is accepted (redundant, harmless) and gets no extra step.
- Release: minor bump is not possible without breaking `^0.8.x` ranges of dependent packages; the coordinator rule
  applies (patch when a dependent pins `^0.8`), decided at release time.

## Progress

- [ ] Phase 1: schema, contact point check, body and steps
- [ ] Phase 2: docs
- [ ] Implementation review
