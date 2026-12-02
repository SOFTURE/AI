---
change_id: config-language-grafana-rules-1595
---

# Research

## Facts

- `tools/config/src/language/index.ts` `findPolishText(path, text)` checks every line for a Polish diacritic, then a
  Polish word; `isExempt` skips lockfiles, `messages/` and `pl/` folders.
- `owner-fields.ts` `readOwnerFieldValues(path, text)` returns owner-field string values for `context/state.json` and
  `context/workflow.json` (or `null`), and `blankOwnerFieldValues(line, values)` empties JSON string literals whose
  decoded value is in the set, in one linear pass. Unparsable JSON is checked in full.
- `foundation/observability/src/node/grafana/rules-location.ts`: `GRAFANA_RULES_PATH = "ops/grafana/rules.json"`.
  README "The rules file": `folder { uid, title }`, `receiver`, `group`, `intervalSeconds`, `rules[]` of Grafana
  provisioning rules (`uid`, `title`, `condition`, `data`, other fields such as `annotations`, `labels` passed on).
- Grafana puts the rule title and the `annotations` (`summary`, `description`, custom keys) into the notification;
  labels are routing and grouping keys, the uids and queries are code.
- `@softure-ai/observability` does not depend on `@softure-ai/config`; config cannot import the observability path
  constant, so it repeats it (both are documented).

## Options

1. `grafana check` / `apply` also look for `ops/grafana/<lang>/rules.json`: two places again, against #1589's goal.
2. The gate skips the owner-facing values of `ops/grafana/rules.json` (title, folder title, annotations): one path,
   the rest of the file stays checked. Same mechanism as #1590.
3. Document `pl/rules.json` with `--rules`: what the adopting app already does; keeps the split.

Recommendation: option 2.
