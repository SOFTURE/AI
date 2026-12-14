---
change_id: mcp-access-grants-at-asked-time
title: "mcp-access: the connected apps list is read at the moment asked"
status: archived
archived_at: 2026-12-14
roadmap_item: null
issue: null
branch: fix/mcp-access-grants-at-asked-time
created: 2026-12-14
updated: 2026-12-14
---

## Intent
`getTokenManagerProps({ now })` computed token statuses at `now` but listed the OAuth grants at the module clock's
real now. The test `token-manager-props-589` creates its grant at a fixed 2026-09-15 with a 90-day refresh token,
so from 2026-12-14 12:00 UTC the grant counted as expired and the test failed, blocking the files@0.14.0 release
(run 49301230293). List the grants at the same moment.

## Notes
Research skipped: the cause is the one line that reads the clock (`listOAuthGrants`), confirmed by the test going red
on the old code and green on the new.

## Done
- `listOAuthGrants(ctx, userId, now?)`, `getTokenManagerProps` passes its `now`; test in `oauth.test.ts`.
