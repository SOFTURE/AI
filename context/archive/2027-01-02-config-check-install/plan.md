# Plan: config-check-install

## Approach
- `src/cli/check-install-command.ts`: `findMissingOptionalPackages({ cwd, platform })` and `runCheckInstall(argv,
  options)`; `src/cli/check-install.ts` the bin entry; `package.json` `bin.softure-check-install`.
- Exit 0 when nothing is missing, 1 with one line per missing `path@version` and a hint to re-run the install, 2 for a
  usage error or no readable `package-lock.json` (lockfileVersion 2 or 3).
- Tests with fixture lockfiles in a temp folder: missing package found, present package passes, version mismatch,
  other-platform package ignored, package of an absent dependent ignored (`--omit=dev`), nested placement, `!os`
  negation, libc on Linux, usage errors.
- README section and CHANGELOG `## Unreleased`; release as 0.4.0 after the merge.

## Decisions (auto)
- D1 Report only, no repair inside the bin: the app owns its install command and flags.
- D2 Check only optional dependencies: a missing required dependency already fails `npm ci`.

## Phase 1: the bin
- Red: the tests fail before the module exists.
- Done when: config tests, typecheck, lint (incl. language gate), build green.

## Risks and rollback
- A false positive would fail an app's install step; the dependent-present rule and the platform match keep it to
  packages npm would install. Rollback: revert the PR; apps drop the call.

## Progress
- [ ] Phase 1
