---
change_id: db-template-global-setup
verdict: approved
---

# Implementation review

- `createTemplateSetup` names the template with the same `computeTemplateName` the workers use, with the same
  extension names, so the stored file is the one `loadOrBuildTemplate` reads; the first test proves it (the hook runs
  once, in the setup, and a fresh module instance loads the template without migrating).
- The folder logic is shared with the existing entry (`prepareTemplateDir`), whose behaviour and tests are unchanged.
  A folder already set is kept, so several setups compose and only the first one removes the folder.
- Failures: an unnamed custom hook and a failed migration both reject and leave no folder the setup created; the
  migration error is the one `createTestDatabase` throws.
- Docs: README shows the setup file and the config line; CHANGELOG has an Unreleased entry with the migration step.

Evidence: `npx vitest run foundation/db` 27 files passed (267 tests); typecheck, lint (ESLint and language) and the
db build pass. `tests/repo` passed except `deploy-workflows.test.ts`, which needs `ssh-keygen` (container only;
installed before the push).

Verdict: approved.
