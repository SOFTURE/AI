# Implementation review: connections-mailing-user-agent

Verdict: approve.
- Every outbound call named in the issue now carries a `User-Agent`: `apiHeaders` (all GitHub App calls), the user
  code exchange, `postForm` (module and `/user-oauth` token, refresh and RFC 7009 revoke), the bearer revoke, and
  `resend()`. A blank option falls back to the default, so a misconfigured empty string never sends an empty header.
- `requestWithConnection` adds the module's value only when the caller's headers have none (case-insensitive, any
  `HeadersInit` shape), kept as pairs so an invalid caller value is still only parsed inside `requestJson`'s try.
- The fakes now refuse a request without the header (403), which is what made the existing suites the regression
  test: 101 connections and 21 mailing tests went red before the fix.
- No core change and no version bump: CHANGELOG entries sit under `## Unreleased` for the coordinator's batch
  release. connections has no dependent in the repository, so 0.9.0; mailing is pinned `^0.3.0` by alerts, auth,
  billing and waitlist, so a patch, 0.3.3.
