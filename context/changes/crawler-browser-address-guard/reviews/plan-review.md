---
change_id: crawler-browser-address-guard
verdict: approved
---

# Plan review

- Intent covered: the page URL, redirects, subresources and WebSockets all pass the proxy; the robots loader no
  longer turns a refusal into "allow all". Both points of the review's fix are there, the route-based variant
  replaced by a proxy for the reason in research.md.
- Compatibility: new option and seam are optional; the default ports equal the HTTP fetcher's default.
- Safety: the proxy listens on 127.0.0.1 only and connects to the address it checked (no rebinding window).
- Tests: loopback reached only through the explicit seam; the refusal tests assert the fixture server saw no request.
- Portability: Chromium tests skip without a browser, as before.

Verdict: approved.
