---
change_id: auth-safe-next-path-dot-segments
title: "auth: toSafeNextPath refuses a path that normalises to another host (issue #1972)"
status: archived
roadmap_item: null
issue: 1972
branch: claude/project-thread-b6fk9f
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
`toSafeNextPath` from `@softure-ai/auth` never returns a path that a browser reads as another host. Today the
`//` and `/\` checks run on the raw input, and `new URL` removes dot segments afterwards, so the normalised result can
start with `//` (a network-path reference) and the login redirect leaves the app.

## Context
- Issue #1972, labels `bug`, `security`, `pkg: auth`.
- `modules/auth/src/safe-next-path.ts`; callers: the login/sign-up actions, the OIDC flow, `resolveRedirectTarget`.

## Scope
- Apply the protocol-relative check to the normalised path before returning it.
- Tests for the inputs named in the issue; CHANGELOG entry under `## Unreleased`.
- Out of scope: the version bump and release (the coordinator releases auth together with other changes).

## Decisions (auto)
- Fall back (not repair) when the normalised path starts with `//` or `/\`: same rule as the raw check, no guessing.

## Notes
- research and frame skipped for depth: the issue names the cause, the line and the fix; research.md records the check.
