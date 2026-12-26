---
change_id: crawler-browser-address-guard
status: archived
---

# Research: an address guard for the Playwright fetcher

## What exists (crawler 0.1.6)

- `createPlaywrightFetcher` checks only the scheme, then `page.goto(url)`. Chromium resolves and connects itself, so
  loopback, RFC 1918 and link-local metadata addresses are reachable, through redirects and subresources too.
- The HTTP fetcher and the robots loader use `fetchGuardedPage` from `@softure-ai/security/server` (address check in
  the socket's lookup, every redirect hop checked, port allowlist). The robots loader maps
  `security.outbound_blocked` to `ALLOW_ALL`, so a private host passes the robots check.

## Findings

- `page.route`/`context.route` do not see redirect hops (Playwright docs: the handler is called only for the first
  URL of a redirect chain), and they do not cover WebSockets unless routed separately. A route-only guard leaves the
  redirect path of the report open.
- Replaying every request from Node (`route.fetch`) would close it but changes the browser's TLS and HTTP fingerprint
  and cookie handling, which the persistent-profile fetcher exists to keep.
- A proxy sees every connection the browser opens: navigations, each redirect hop, subresources, WebSockets, service
  workers. With a proxy Chromium resolves no host itself for http(s); the proxy does. Chromium bypasses the proxy for
  loopback by default; the bypass rule `<-loopback>` removes that. HTTPS stays end to end through `CONNECT`.
- A local proxy that resolves the host, refuses it unless every address is public (`isPublicAddress`) and connects
  to the address it checked closes DNS rebinding too (the checked address is the connected one).
- WebRTC can open UDP outside a proxy; `--force-webrtc-ip-handling-policy=disable_non_proxied_udp` keeps it in.
- Playwright 1.66 in the repository; the peer range `^1.50.0` has `proxy.bypass`.
