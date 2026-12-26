---
change_id: crawler-browser-address-guard
status: active
---

# Plan: guarded browser fetches

Input: change.md, research.md. Complexity: small-medium (one entry point, one new file).

## Phase 1: the guarded proxy and the fetcher

Files: `src/browser/guarded-proxy.ts` (new), `src/browser/index.ts`, `src/server/http-fetcher.ts`;
tests `tests/browser.test.ts`, `tests/units.test.ts`.

- `startGuardedProxy({ allowedPorts, isAllowedAddress, resolveHost })` on `127.0.0.1:0`: `CONNECT` and absolute-URI
  HTTP requests; the port must be allowed, an IP literal must be allowed, a name must resolve to allowed addresses
  only, and the proxy connects to the address it checked. A refusal closes the connection.
- `createPlaywrightFetcher(options, seam?)`: new `allowedPorts` (default 80, 443); the seam takes `isAllowedAddress`
  and `resolveHost` (the testing `loopbackHttpSeam` fits). The proxy starts with the first browser, every context
  launches with `proxy: { server, bypass: "<-loopback>" }` and WebRTC kept on the proxy; `close()` stops it.
- `fetchPage` checks the URL first (port, address): a private or blocked URL is `crawler.invalid_url`, not transient.
  When the navigation fails, the main-frame URLs it went through are checked the same way, so a redirect to a
  private address is `crawler.invalid_url` too.
- The robots loader maps `security.outbound_blocked` and `security.outbound_invalid_url` to `DISALLOW_ALL`.
- Evidence: Chromium tests on fixture servers: a loopback page refused by default with no request reaching the
  server; a redirect to a private name and to `169.254.169.254` refused; a subresource on a private host never
  requested; the existing render test through the proxy with the loopback seam. A unit test for the robots verdict.

## Phase 2: docs, changelog, gates

README (browser section), CHANGELOG `## Unreleased`. Gates: typecheck, lint, `vitest run modules/crawler tests/repo`,
build.

## Progress

- [ ] Phase 1: the guarded proxy and the fetcher
- [ ] Phase 2: docs, changelog, gates
- [ ] Implementation review

## Decisions (auto)

- A local guarded proxy rather than `page.route`: routes miss redirect hops and WebSockets.
- Refused by the guard = `crawler.invalid_url` (permanent), as the HTTP fetcher answers.
