# Implementation review: deploy-pin-traefik-cloudflared

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | The accepted exception `QR-15290dbb` in `quality-review.ignore` (floating tags in init's files) no longer holds: every image init writes is pinned now. | Fixed: the entry is removed, so the review flags a floating tag again. |
| 2 | Warning | The refresh moves cloudflared from 2026.10.1 to 2026.12.0. | Accepted: the issue asks for the refresh path; the CHANGELOG names the bump. |
| 3 | Suggestion | `findNewestRelease` could live in `src/` and be exported. | Rejected: only the refresh script uses it; it is tested from `tests/image-pins-file.test.ts`. |
| 4 | Suggestion | The hand-written e2e fixtures in `tools/host` still name `traefik:v3.3`. | Rejected: they model existing servers, not files init writes. |
