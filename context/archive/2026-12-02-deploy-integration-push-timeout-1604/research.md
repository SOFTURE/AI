---
change_id: deploy-integration-push-timeout-1604
---

# Research

## Facts

- `tools/deploy/src/integration/git-notes.ts`: `NETWORK_TIMEOUT_MS = 2 * 60_000`; `tryRemoteGit` runs every network
  git (`fetch`, `push`) with it, `readRemoteRef` runs `ls-remote` with it. `execFileSync` kills git with `SIGKILL` at
  the limit; `readFailure` then reports `git gave no answer within 120 s`.
- `pushCommitToRef` (the push of `refs/heads/integration/<name>`, `run-integration.ts` `runIntegration`) and
  `pushIntegrationNotes` (`recordIntegration`, the workflow's side) are the two pushes. A `git push` runs the local
  `pre-push` hook before it talks to the remote; lefthook-based apps run their unit suite there.
- `integration run` prints `integration run: origin refused <ref> (<reason>); the run did not start.` on a failed
  push (`cli/integration-command.ts`), which is the message in the issue.
- `--wait-minutes` (default 30) bounds only the wait for the note after the push.
- `tools/deploy/tests/integration-cli.test.ts` drives the CLI against a bare repository; no unit test covers
  `git-notes.ts` directly.

## Options

1. A fixed, long push limit (60 minutes) for both pushes; reads keep 2 minutes. No new flag.
2. A `--push-timeout` flag. More surface; the hook's length is the app's, and a hung push is the rare case.
3. No limit for pushes. A push that hangs on the network would then hang the run forever.

Recommendation: option 1.
