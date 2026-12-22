# Implementation review: marketing-kit-pinned-clip-download

Verdict: approve. The default transport resolves inside the socket's lookup with the same rule and refuses there
with the same `input` failure; the test with a real local server shows the check before the request passing, the
connect-time lookup refusing, and no request reaching the server. No pooled socket, no redirect followed, statuses
without a body answered with none, an abort ends the request and the body with the caller's reason. A caller's
`fetch` is unchanged.
