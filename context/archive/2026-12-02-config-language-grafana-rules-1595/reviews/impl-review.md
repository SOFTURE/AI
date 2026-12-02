---
change_id: config-language-grafana-rules-1595
verdict: approved
---

# Implementation review

Reviewed the branch against plan.md (master b1b5dea).

- Phase 1 (b4f0a40): `readOwnerFieldValues` also returns, for `ops/grafana/rules.json` at the root or under any folder,
  the folder `title`, each rule's `title` and every string under its `annotations`; `findPolishText` blanks them with
  the existing one-pass scanner, so no new regex. Five new tests: both paths pass, labels / receiver / group still
  fail, other paths and an unparsable file are checked in full. They were red before the change.
- Phase 2 (63d5803): config README "Language gate" and CHANGELOG `## Unreleased` with the migration; observability
  README "Where the rules live" says the texts may be in the owner's language.
- Check by hand: the built `softure-check-language ops/grafana/rules.json` on a file with Polish title, folder title
  and summary exits 0.
- Gates: `vitest tools/config/tests` 156 passed; eslint and tsc clean; `npm run build -w @softure-ai/config` ok;
  `npm run lint:language` clean.

Verdict: approved.
