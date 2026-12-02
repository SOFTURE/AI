# Implementation review: marketing-kit-frame-aligned-segments

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | The draft's inputs still read `seconds` and pad with `tpad`; the trim by frames sets the stream's length, so a stream short of its frames by rounding clones at most one frame. | Suggestion | Accepted: measured identical frame colours in single and pieces drafts. |
| 2 | The golden one-run arguments (`tests/fixtures/draft-assembly/single-args.json`) changed only in the segments' trims and the xfade's duration (0.333 -> 0.333333). | Suggestion | Regenerated and diffed: no other argument moved. |
| 3 | Stutter and composed-set times moved from 2.167 / 8.167 to 2.166 / 8.166: the old times fell after their frame and showed a frame late. | Warning (bug fixed) | Tests updated with the reason. |
| 4 | `tests/repo/deploy-workflows.test.ts` fails in this sandbox on master too (no `ssh-keygen`); unrelated. | Suggestion | No change; CI runs it with its tools. |

| 5 | CI's ffmpeg 7.1 job caught a second cause: pieces encoded without an output rate lost their last frame. Fixed with `-r 30` on each piece, measured on the app's worker image. | Critical | Fixed in this change. |

Plan drift: one fix added from CI, recorded in Progress. Progress is honest: every criterion has its command and result.
