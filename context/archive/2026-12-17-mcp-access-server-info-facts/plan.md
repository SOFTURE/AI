# Plan: mcp-access-server-info-facts

## Approach
Add `facts` to `ServerInfoToolOptions`; `readServerInfo` awaits it through `readFacts` (failure: `{}` and one error-class
log line) and spreads it before the tool's own keys.

## Phases
1. **Facts, test-first.** `tests/server-info-facts.test.ts` red, then the option and `readFacts`.
2. **Release.** README, CHANGELOG 0.7.13, version bump in package.json, module.json, `src/index.ts`, lockfile.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, CI green; 0.7.13 released.

## Progress
- [x] 1 Facts, test-first (5 tests)
- [x] 2 Release (CHANGELOG 0.7.13, version bump; published by auto-release after the merge)
