# Implementation review: guarded-fetch-and-server-options

Verdict: approve. The diff matches the plan. mcp-access: `readServerOptions` runs in parallel with the version and a
rejection fails that request's server; fixed options reach the measurement as before. security: the scheme is checked
before the port, so plain http is `outbound_invalid_url` rather than `blocked`; headers come from `Request` (lowercase,
content type set for a typed body) and the body gets an explicit `content-length`; 204/205/304 answer a null body; an
abort destroys both the request and a response still streaming and rejects with the signal's reason as an `Error`;
other failures are wrapped with `cause`. Exports and README tables match the code. No finding left open.
