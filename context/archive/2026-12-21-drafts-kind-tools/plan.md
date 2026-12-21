# Plan: drafts-kind-tools

## Phase 1 (TDD)
- Tests (`modules/drafts/tests/drafts.test.ts`): a kind with a tool set and `maxSteps` calls the tool and stores the
  final text; a builder gets the subject and context; a revision passes the tools again; a kind without tools sends
  no tools; options refuse a `maxSteps` below 1 and tools that are neither an object nor a function.
- Code: `DraftTools`, `DraftKind.tools` and `maxSteps`, `kindSchema`, `generateDraftText` options object resolving the
  builder, both callers; export `DraftTools`.
- `@softure-ai/llm` ranges `^0.4.2` (package.json and the lockfile's workspace entry), README, CHANGELOG, version 0.2.0.
Done when: `npx vitest run modules/drafts` passes; `npm run typecheck`, `npm run lint` pass; build of drafts passes.

## Progress
- [x] Phase 1 (7fe1bce): `npx vitest run modules/drafts` 59 passed; `npm run typecheck` and `npm run lint` clean.
