# Implementation review: deploy-tools-images-per-app

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | The legacy `softure-deploy-tools:*` tags stay on a host until removed by hand. | Accepted (plan D2): no app can tell whose they are; the CHANGELOG's migration note gives the two commands. |
| 2 | Suggestion | `run_in_tools` repeats the `docker run` line for the retry. | Accepted as is: two plain lines read better than a loop for one retry. |
| 3 | Suggestion | The image-pins refresh rides this release. | Accepted: the release step requires `image-pins --check` to pass; same tags, new digests, listed in the CHANGELOG. |

Plan drift: the image-pins refresh (required by the release check) was added to the CHANGELOG; nothing else.
