---
change_id: deploy-integration-push-timeout-1604
status: archived
---

# Plan: the integration run's push waits for the app's pre-push hook (issue #1604)

Input: change.md, research.md. Complexity: small (one file of code, docs).

## Phase 1: push time limit (TDD)

Files: `tools/deploy/src/integration/git-notes.ts`, `src/integration/run-integration.ts`,
`src/integration/git-notes.test.ts` (new).

- Red test first: with `node:child_process` mocked, `pushCommitToRef` and `pushIntegrationNotes` run git with a
  60-minute limit, `readRemoteRef` and `fetchIntegrationNotes` with 2 minutes; a push killed at its limit reports
  `git push gave no answer within 60 min (the app's pre-push hook runs first)`, a killed read keeps
  `git gave no answer within 120 s`.
- `PUSH_TIMEOUT_MS = 60 * 60_000`; `tryRemoteGit` and `readFailure` take the limit and a describer of it.
- `runIntegration` logs `pushing <sha> to <ref> (the app's pre-push hook runs first)` before the push.

## Phase 2: docs

README (Integration run) and `tools/deploy/CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- Option 1 of the research: a fixed 60-minute limit for pushes, no flag.
- Release: patch (0.7.12), with the `deploy-cli-version` defaults bumped with it.

## Progress

- [x] Phase 1: push time limit (af7ace0)
- [x] Phase 2: docs (2b316d4)
- [x] Implementation review
