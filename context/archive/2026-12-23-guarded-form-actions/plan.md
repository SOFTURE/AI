# Plan: guarded-form-actions

## Approach
One phase: the hook in ui with its tests (browser and server render), then every module form switched with a
rejection state, a rejection test per form, the repository guard, changelogs and the ui version.

## Phases
### Phase 1: guarded form actions
- `foundation/ui/src/ui/guarded-action-state.ts`, exported; tests `guarded-action-state.test.tsx` (rejection,
  pass-through, onRejected arguments, synchronous throw, `getSubmittedText`) and `-server.test.tsx` (form post kept).
- Modules: auth (auth-forms, invitation-panel), billing (payment, grant, trial, history, lookup, requests),
  mcp-access (both issue forms), waitlist, privacy, connections, feature-switches, jobs, mailing.
- `tests/repo/guarded-action-state.test.ts`; `<module>/tests/rejected-action.test.tsx` each.
- Done when: typecheck, lint and the tests of the ten packages and `tests/repo` pass.

## Progress
- [x] Phase 1: guarded form actions (570775e; server-render test red with the wrapper also on the server; after:
  `npx vitest run foundation/ui modules/{auth,billing,mcp-access,waitlist,privacy,connections,feature-switches,jobs,mailing}`
  4773 passed, `npm run typecheck`, ESLint and the language gate green)
