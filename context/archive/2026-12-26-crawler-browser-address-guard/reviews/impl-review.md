---
change_id: crawler-browser-address-guard
verdict: approved
---

# Implementation review

- Plan followed: `src/browser/guarded-proxy.ts` (proxy, `findHostTarget`, `checkBrowserUrl`), `createPlaywrightFetcher`
  with `allowedPorts`, the seam, the proxy on every context (`bypass: "<-loopback>"`, WebRTC kept on the proxy), the
  pre-check and the redirect check after a failed navigation; README and CHANGELOG.
- Security: the proxy listens on 127.0.0.1 only; IP literals are checked as they are, names must resolve to allowed
  addresses only, and the socket goes to the checked address, so rebinding between check and connect is closed. A
  refused plain-HTTP request drops the connection (no proxy answer can become the stored page); a refused `CONNECT`
  answers 403. Credentials in a URL and non-http(s) schemes are refused before navigation.
- Compatibility: `createPlaywrightFetcher(options)` keeps working; a fetch to a public site behaves as before except
  that the browser's connections pass a local proxy (TLS stays end to end through `CONNECT`). The resource-blocking
  route uses `fallback()`, so a route an app adds to the context still runs.
- Tests: Chromium tests use names from a seam table, so no real DNS and no second loopback address are needed (macOS
  safe); refusal tests assert the fixture server saw no request.
- Not taken from the review: robots refusal as `DISALLOW_ALL` (plan Decisions).

Verdict: approved.
