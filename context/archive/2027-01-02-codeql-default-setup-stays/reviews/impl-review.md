# Implementation review: codeql-default-setup-stays

Verdict: approve.

- Matches #2210: default setup untouched, so scanning goes on exactly as before; the dormant workflow (it never ran,
  its jobs waited for an unset variable) and everything only it used are gone.
- `scripts/ci/changed-files.mjs` stays with its tests: ci.yml and e2e.yml depend on it through `affected.mjs`.
- The owner entry is settled at its origin in the archived roadmap, not re-worded; the CU-3 row is `dropped`, which the
  doctor accepts for an archived roadmap; `state.json` is left to the roadmap-sync workflow (`cloudState: "action"`),
  and its preview lists no owner entry.
- Gates: ESLint, the language gate, the moved tests and `ci-affected.test.ts`, doctor.
