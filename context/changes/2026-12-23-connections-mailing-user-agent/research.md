# Research: connections-mailing-user-agent

## Findings
- GitHub's REST API requires a `User-Agent` and answers 403 without one (docs: "Getting started with the REST API",
  User-Agent). Undici (Node's `fetch`) sends `node` by default; the Workers runtime sends none.
- connections: every GitHub App call builds headers in `apiHeaders()` (no `user-agent`); `exchangeGithubUserCode`
  passes `{ accept }` only. The module's token calls go through `token-client.ts` `postForm` (used by `flow.ts`,
  `tokens.ts`, `credentials.ts` with the module options, and by `user-oauth/client.ts` with call options);
  `user-oauth` bearer revocation calls `requestJson` directly. `server/request.ts` forwards the caller's headers and
  adds the credential header (`withCredentialHeader`).
- mailing: `resend()` posts with `Authorization`, `Content-Type`, `Idempotency-Key` only.
- Fakes: `testing/fake-github-app.ts` and `testing/fake-provider.ts` route requests in a fake `fetch`; neither checks
  the header, so the regression is invisible on Node.
- core's `requestJson` does not touch `user-agent`; `new Headers(init)` keeps one the caller passes.

## Options
1. Per package default + option (chosen): small, no core change, no clash with #1965.
2. `userAgent` in core's `requestJson`: one place, but changes core's API and couples releases.
