# Plan: entity-resolution-package

## Approach
Copy `templates/package/` to `modules/entity-resolution/`. Pure key normalisers and the rule score in `src/keys.ts`
and `src/score.ts` (exported from `.`), tables in schema `entity_resolution` (one migration), server functions in
`src/server/`, the LLM judge in `src/server/judge.ts`, the admin page in `src/next/` with lists in `src/ui/`.

## Decisions (auto)
- D1 Keys: `domain`, `phone` (E.164), `email`, `social` (`<platform>:<handle>`), `tax_id`, plus app-defined lower-case
  types normalised as trimmed lower case. Hard types default to all five; `hardKeyTypes` overrides. Address and geo
  feed the score, not the keys.
- D2 Platform keys: `platformKeys` in options plus a `platform_keys` table (`markPlatformKey`, `unmarkPlatformKey`);
  a platform key is stored but never attaches, merges or blocks.
- D3 Blocking: entities sharing a non-platform key or a name token (3+ letters, legal forms dropped), at most 50
  candidates by shared token count.
- D4 Score in [0, 1]: name (bigram Dice of sorted tokens, weight 0.5), address (0.2), geo (1 within 50 m, 0 beyond
  1000 m, linear between; 0.2), shared soft keys (0.1); weights renormalised over components both sides have.
  `thresholds: { merge: 0.85, review: 0.6 }`.
- D5 Concurrency: every write path takes one transaction-scoped advisory lock; the judge runs outside it.
- D6 Judge limit per run (`judge.maxCallsPerRun`, default 20); a run is one `ingestObservations`, `runDedupe` or
  `resplitEntity` call; over the limit, a judge failure or `unsure` goes to the review queue.
- D7 Undo: a merge row records the observations it moved; `undoMerge` re-activates the absorbed entity, moves those
  observations back from wherever they are now, and remembers the pair as rejected. Undo of an attach moves the
  observation to a new entity. Rejections are copied (not moved) to the survivor on merge, so an undo keeps them.
- D8 Admin: `EntityResolutionAdminPage` behind `adminRole` (review queue accept/reject, recent merges with undo,
  suspicious entities with more than `suspicious.maxDistinctHardKeys` distinct values of one hard key type).

## Phase 1: package, keys and score (test-first)
- Files: `modules/entity-resolution/**` scaffold, `src/keys.ts`, `src/score.ts`, `tests/keys.test.ts`, `tests/score.test.ts`.
- Done when: normalisation tests (Polish and international phones, www and no-www domains, emails, social URLs, tax
  ids) and score tests pass.

## Phase 2: tables and server functions (test-first)
- Files: `migrations/0001_create_entity_resolution.sql`, `src/schema.ts`, `src/server/*`, tests.
- Done when: tests for hard-key attach, platform keys, thresholds, undo of a merge after later attaches, rejected
  pairs, resplit, dedupe, suspicious entities, the judge limit and the fake LLM pass.

## Phase 3: admin page and README
- Files: `src/next/*`, `src/ui/*`, `src/messages/en.ts`, `README.md` (twelve sections), `CHANGELOG.md`.
- Done when: typecheck, lint, the module and repository tests and the build are green.

## Verification
- `npx vitest run modules/entity-resolution tests/repo`; `npm run typecheck`; `npm run lint`; `npm run build -w modules/entity-resolution`; CI on the pull request.

## Progress
- [x] Phase 1: package, keys and score (ac589b8): 44 key and score tests, test-first against the stubs; Polish names in
  `tests/pl/`.
- [x] Phase 2: tables and server functions (ac589b8): hard-key attach, platform keys (configured and marked), the
  thresholds, the judge (yes / no / unsure / failure / per-run limit) with a scripted judge and the fake LLM, updates,
  dedupe, resplit, undo after later attaches and after the survivor merged again, undo of an attach, rejected pairs
  and re-check, review accept / reject, suspicious entities, table constraints, the health probe.
- [x] Phase 3: admin page and README (664985a): `ReviewQueue`, `MergeHistory`, `SuspiciousList` (happy-dom tests),
  `EntityResolutionAdminPage` and its actions, architecture test (no raw colours, no inline copy, ui classes only).
  `npx vitest run modules/entity-resolution tests/repo`: 1213 tests, 0 failed; `npm run typecheck`, `npm run lint`
  and `npm run build` green.
