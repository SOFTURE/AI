# Implementation review: mcp-access-ended-tokens-limit

Verdict: approve. The diff matches the plan. `insertToken` deletes, under the owner's advisory lock and in the same
statement as the expired rows, only the owner's rows created strictly before `users.password_changed_at`: exactly the
rows `findValidToken` refuses and `pruneAccessTokens` deletes, so no working token is lost and a token issued in the
same instant as the change stays (its test still passes). The new test fails without the fix. The prune test now
prunes before issuing, since issuing already removes the ended token, and checks that a token issued after the
change survives a prune. CHANGELOG 0.7.14 and the version bump are in; dependents' ranges (`^0.7.13`, `^0.7.0`)
accept the patch.
