---
change_id: deploy-integration-push-timeout-1604
title: "deploy: the integration run's push waits for the app's pre-push hook (issue #1604)"
status: archived
archived_at: 2026-12-02
roadmap_item: null
issue: 1604
branch: claude/project-thread-djcvrx
created: 2026-12-02
updated: 2026-12-02
---

## Intent

Close [issue #1604](https://github.com/SOFTURE/AI/issues/1604): `softure-deploy integration run` kills its push of
`integration/<name>` after 2 minutes, but that push runs the app's `pre-push` hook, which in an adopting app runs the
unit suite for about 20 minutes. The run never starts from a cloud session.

## Context

Labels: `bug`, `deploy`. Package: `tools/deploy` (`@softure-ai/deploy` 0.7.11 on npm).

## Scope

- Pushes (`integration run`'s push of the integration ref, `integration record`'s push of the notes) get their own
  time limit, long enough for an app's pre-push hook; pure network reads (`ls-remote`, fetches) keep 2 minutes.
- The refusal reason names the limit that was hit.
- `integration run` logs before the push that the app's pre-push hook runs first, so a long silent wait is explained.
- README (Integration run) and CHANGELOG `## Unreleased`.

## Constraints

- The push still goes through the app's hooks (never `--no-verify`): the hook is the app's own gate.
- Network reads keep their 2-minute limit and their messages.

## Notes

- Framing: skipped. The issue names the cause (`NETWORK_TIMEOUT_MS` on the push) and the fix.
- Delivered by af7ace0 (time limits, log line, tests) and 2b316d4 (docs); merged through the pull request that closes
  #1604.

## Done

- `@softure-ai/deploy`: pushes of the integration run (the integration ref, the notes) get 60 minutes for the app's
  pre-push hook, reads keep 2 minutes; a killed push names its limit and the hook; `integration run` logs the push
  before it starts; README and CHANGELOG `## Unreleased`. Released as a patch (0.7.12).
