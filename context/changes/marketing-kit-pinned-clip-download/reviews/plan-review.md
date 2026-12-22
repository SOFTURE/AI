# Plan review: marketing-kit-pinned-clip-download

Verdict: approve. The test reproduces the finding with a real socket and no network: the check before the request
passes and the connect-time lookup refuses, and the server proves nothing was sent. The transport is only the default;
callers that pass `fetch` are unchanged. No new option and no new dependency.
