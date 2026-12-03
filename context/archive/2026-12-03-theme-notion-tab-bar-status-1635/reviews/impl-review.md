# Implementation review: theme-notion-tab-bar-status-1635

Verdict: approve. The status is data: the theme picks the icon (the shapes of `ResultBadge`) and the colour
(`TONE_TEXT`, neutral as muted), hides the mark and appends the label as `sr-only` text, so the tab's accessible name
reads "label, status" (a test strips the markup and checks the text). `size-3.5!` is needed and measured: the mark is
14 x 14 inside a tab whose `[&_svg]:size-4` would otherwise win. `current={null}` only guards the scroll; the overflow
marks still follow scrolling (happy-dom tests). The sub level is a separate class string, so the top strip's markup is
unchanged (the pinned-markup tests and every other fixture entry are untouched), and `cn` lets the touch class replace
the sub height and padding (tested). README, CHANGELOG, the gallery cases and the artifact describe the same
behaviour. No findings.
