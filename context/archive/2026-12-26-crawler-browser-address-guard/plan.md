---
change_id: crawler-browser-address-guard
status: archived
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
- The robots loader keeps "no rules" for a host the guard refuses (see Decisions); a comment says why.
- Evidence: Chromium tests on fixture servers: a loopback page refused by default with no request reaching the
  server; a redirect to a private name and to `169.254.169.254` refused; a subresource on a private host never
  requested; the existing render test through the proxy with the loopback seam. Unit checks of `checkBrowserUrl` and a raw `CONNECT` through the proxy.

## Phase 2: docs, changelog, gates

README (browser section), CHANGELOG `## Unreleased`. Gates: typecheck, lint, `vitest run modules/crawler tests/repo`,
build.

## Progress

- [x] Phase 1: the guarded proxy and the fetcher (52681bc; `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium vitest run
  modules/crawler/tests/browser.test.ts`: 8 of 8, three runs in a row; a loopback page refused with no request at the
  fixture server, redirects to `internal.test` and `169.254.169.254` refused as `crawler.invalid_url`, http and https
  subresources on `internal.test` never requested, a `CONNECT` to a private host or port 22 answered 403)
- [x] Phase 2: docs, changelog, gates (52681bc; `npm run typecheck` 0, `eslint modules/crawler` 0, `lint:language` 0,
  `vitest run modules/crawler`: 49 passed, 4 skipped without a Chromium path)
- [x] Implementation review (reviews/impl-review.md, approved)

## Decisions (auto)

- A local guarded proxy rather than `page.route`: routes miss redirect hops and WebSockets.
- Refused by the guard = `crawler.invalid_url` (permanent), as the HTTP fetcher answers.
- The review's third point (robots refusal as `DISALLOW_ALL`) is not taken: with both fetchers guarded, a refused
  host already fails with `crawler.invalid_url` (counted as a failure), while `DISALLOW_ALL` would end it as
  `crawler.robots_disallowed`, a wrong reason. The existing test "counts a URL the guarded fetcher refuses as a
  failure" pins that answer.
