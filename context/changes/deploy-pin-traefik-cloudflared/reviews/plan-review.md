# Plan review: deploy-pin-traefik-cloudflared

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | Removing two keys of the exported `TEMPLATE_VERSIONS` changes a public type. | Accepted: nothing in the repository reads them; the release is a patch and the CHANGELOG names `IMAGE_PINS` as the replacement. |
| 2 | Warning | cloudflared's tag list is paged; reading only the first page would pick a 2023 tag. | Accepted: the script follows the `Link` header to the last page. |
| 3 | Warning | `latest` may move between the two requests. | Accepted: a digest mismatch fails with "run again later", as for the other pins. |
| 4 | Suggestion | Pin the `registry:2` image of the e2e server too. | Rejected: test-only, pulled from the mirror, not shipped to apps. |
