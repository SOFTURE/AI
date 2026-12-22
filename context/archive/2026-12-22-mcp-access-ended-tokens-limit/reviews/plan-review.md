# Plan review: mcp-access-ended-tokens-limit

Verdict: approve. The delete runs under the owner's advisory lock that already guards the count, so two concurrent
issues cannot both pass the limit. It removes only rows the lookup already refuses and the prune job would delete,
scoped to the owner, so no working token is lost; the same-instant case (`created_at = password_changed_at`) stays
valid because the condition is strict. The test fails without the fix and states the behaviour.
