# Plan: marketing-kit-shared-normalized-clips

## Approach
A small module `normalize-cache.ts` (key, path, restore, store) and one branch in `runPrepareFootage`: for a stale
clip, with the option set, hash the source and restore the entry when it exists, else normalize (after removing the
old build clip) and store it. The stamp is written in both cases, so the build folder behaves as before.

## Phases
### Phase 1: the shared cache (TDD)
- Tests first: `normalize-cache.test.ts` (key stability and every part changing it, path, restore none, store as a
  link and restore, replace, copy on EXDEV/EPERM/ENOTSUP, other failures propagate without a partial entry);
  `pipeline.test.ts` with ffmpeg (store then hit with progress and log, a fresh build clip untouched, a trim change
  stores a second entry and never writes through the link, a folder per clip, nothing without the option).
- Code, index exports, README, CHANGELOG, version 0.45.2.
- Done when: the tests pass, typecheck, lint and build pass, `normalize-cache.ts` fully covered.

## Decisions (auto)
- Option on `prepareFootage` instead of a new block: the stamp logic stays in one place.
- A function form of the folder: an app that removes a clip's entries with the clip keeps them in the clip's folder.
- Patch release 0.45.2: additive, and `@softure-ai/deploy`'s peer range (`^0.45.0`) accepts it without a deploy release.
- The encoder stays out of the key, as it stays out of the stamp.

## Progress
- [x] Phase 1: the shared cache (TDD) (red first: the new tests failed on the missing module and option; after: `npx vitest run tools/marketing-kit/src/footage/normalize-cache.test.ts tools/marketing-kit/src/footage/pipeline.test.ts` 2 files passed; `normalize-cache.ts` 100 % statements and branches; `npm run typecheck`, ESLint and the language gate pass)
