# Plan review: marketing-kit-estimate-local-clips

Verdict: approve. The test fails today (the URL is probed, so the server sees a request) and pins both outcomes:
refused without a copy, priced from the copy with one. The estimate keeps its no-network contract; prepareFootage
stays the only reader of a clip URL.
