# Plan: mcp-access-grants-at-asked-time

## Approach
Give `listOAuthGrants` an optional `now` (default the module clock's) and pass `getTokenManagerProps`' moment.

## Phases
1. Test then code: `oauth.test.ts` lists a grant before its refresh expiry and none at it; the failing
   `token-manager-props-589.test.ts` goes green.

## Progress
### Phase 1
#### Automated
- [x] 1.1 `token-manager-props-589.test.ts` 1 failed on the old code, 4 passed on the new; `oauth.test.ts` + 589: 29 passed

## Decisions (auto)
- An optional parameter, not a changed signature: every other caller keeps the module clock.
