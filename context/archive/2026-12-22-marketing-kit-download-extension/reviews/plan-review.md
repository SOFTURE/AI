# Plan review: marketing-kit-download-extension

Verdict: approve. The integration test reproduces the finding with real ffmpeg and fails today; the unit test pins
the list. The name stays a hash of the URL, so the cache rule is unchanged apart from the extension.
