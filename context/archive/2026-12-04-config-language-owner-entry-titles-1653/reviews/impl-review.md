---
change_id: config-language-owner-entry-titles-1653
verdict: approved
---

# Implementation review

Reviewed the branch against plan.md (master 78d81fe).

- Phase 1 (e0fc6d0): `readOwnerFieldLine()` returns `true` for an item head inside an owner section (checkbox, a ticked
  one with its tail, `- **Owner step:**` / `- **Owner check:**`); `JSON_OWNER_FIELDS` gains `text`. New tests: a
  Polish title passes in each owner section, ticked `done` / `declined` / `later` tails included, and in a handoff;
  the same heads under `## Done` still fail; `owner_queue[].text` in Polish passes, an unknown key still fails. They
  were red before the change (5 failing).
- Phase 2 (48f0c23): config README "Language gate" and CHANGELOG `## Unreleased`.
- Check by hand: the built `softure-check-language context/state.json context/roadmap.md` on a Polish `text` and a
  ticked Polish title under `## Before the next release` exits 0.
- Gates: `vitest tools/config` 167 passed; eslint and tsc clean (pre-commit); `npm run build -w @softure-ai/config` ok;
  `npm run lint:language` clean.

Verdict: approved.
