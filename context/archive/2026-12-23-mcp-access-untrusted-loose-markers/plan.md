# Plan: mcp-access-untrusted-loose-markers

## Approach
One phase, tests first: one test per variant of the issue's table (plus dash, filler, combining mark, angle brackets,
full-width slash), opening-marker variants with a look-alike colon, idempotence, ordinary text unchanged, the
no-bracket fallback and a timing case on long hostile input. Then the loose pattern in `untrusted.ts`.

## Phases
### Phase 1: loose marker matching
- `modules/mcp-access/tests/untrusted.test.ts`: the cases above (red before the fix).
- `untrusted.ts`: split the marker into letters, gaps and symbols; letters match any case and full width with
  invisible characters between them; a space matches a bounded run of whitespace, invisible characters, dashes, dots
  and underscores; brackets, slashes and colons match their look-alikes; defuse turns matched brackets round.
- README section and CHANGELOG `## Unreleased`.
- Done when: the mcp-access tests, typecheck and lint pass.

## Progress
- [x] Phase 1: loose marker matching (0b7190f; red first: 18 of 25 untrusted tests failed on the old code; after: `npx vitest run modules/mcp-access` 605 passed, `npm run typecheck` and ESLint green)
