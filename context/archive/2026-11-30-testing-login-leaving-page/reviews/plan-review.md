# Plan review: testing-login-leaving-page

Verdict: approve. The research reads the hang in Playwright's source and reproduces it without the fixture's timing
luck: a request failed after its response leaves `Response.finished()` pending forever. Waiting for the request's own
`requestfinished` or `requestfailed` covers both endings and keeps 0.6.1's intent (the body counts against the test
timeout). Recording ended requests from before the click closes the window between the click and the wait, and the
`finally` removal keeps repeated submits from leaking listeners. The red test reproduces the issue deterministically
(navigation on the headers, body later) instead of relying on CI load. A patch fits.
