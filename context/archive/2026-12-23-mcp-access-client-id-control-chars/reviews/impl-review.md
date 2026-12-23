# Implementation review: mcp-access-client-id-control-chars

Verdict: approve.
- The guard is one `\p{Cc}` test next to the existing empty and length checks, before the query, so both callers
  (`validateAuthorizationRequest`, the token handler) get the unknown-client answer.
- Tests: the data layer answers null for NUL, a line break, DEL and a C1 character, and still finds a real client;
  `/token` answers 401 `invalid_client` and `/authorize` shows `unknown_client` for a NUL id. The NUL cases failed
  before the guard (database error, 500).
- Issued ids are `sftmc_` plus base64url, so no real client is refused. No API change: a patch release.
