---
change_id: mcp-access-grants-given-moment
title: "mcp-access: the connected apps list measures grant expiry against the given moment"
status: archived
archived_at: 2026-12-14
roadmap_item: null
issue: null
branch: claude/mcp-access-grants-given-moment
created: 2026-12-14
updated: 2026-12-14
---

## Intent

The master CI is red since 2026-12-14 12:00 UTC: `token-manager-props-589.test.ts` > "lists the user's connected
apps" gets no grant. The test issues the grant on the test clock (`NOW`, 2026-09-15) and asks
`getTokenManagerProps({ now: NOW })`, but `listOAuthGrants` filters `refresh_expires_at > ctx.clock.now()` with the
module's real clock, so the 90-day grant expired on the wall clock. It is a bug, not only a test bomb: the props
builder promises its statuses "for the given moment", and the grants ignored it. `listOAuthGrants` takes an
optional `now` (default: the context's clock), and `getTokenManagerProps` passes its moment. Any other test in the
repository that depends on the wall clock the same way is found and fixed here.

## Context

- `modules/mcp-access/src/server/oauth.ts` `listOAuthGrants`; `src/next/token-manager-props.ts`.
- Red run: https://github.com/SOFTURE/AI/actions/runs/49306413267 (master 73453b1, still on b79d716).

## Constraints

- Backward compatible: the new argument is optional; no version bump of its own (rides the next release).
- Never loosen a test: the tests keep asserting exact values.

## Notes

- research skipped: the cause is reproduced and confined to two functions; the repository-wide check for the same
  pattern is a run of the whole suite with the clock moved forward (plan phase 2).
- frame skipped: a red master with a known cause; no competing framing.

## Done

- `listOAuthGrants(ctx, userId, now?)` and `getTokenManagerProps` pass their moment to the grant list; master CI's
  red test fixed. Rides the next `@softure-ai/mcp-access` release.
