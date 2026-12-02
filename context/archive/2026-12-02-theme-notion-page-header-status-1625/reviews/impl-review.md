# Implementation review: theme-notion-page-header-status-1625

Verdict: approve. The status is the last item of the existing wrapping actions row with `ms-auto`, so it ends at the
header's right edge on whatever line it lands (measured at 1280, 360 and 300 px), and alone on that row with no
actions. The row gains `items-center` only when a status is given, and the no-status markup is byte for byte the same
(a test pins it, and every other gallery case's slot classes are unchanged in the parity fixture). `PageLayout`
inherits the prop through `PageHeaderProps` (a test passes it). The truthiness check matches how `actions` and
`description` are treated. README, CHANGELOG, the gallery cases and the artifact describe the same behaviour. No
findings.
