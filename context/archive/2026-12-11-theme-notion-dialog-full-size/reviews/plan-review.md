---
change_id: theme-notion-dialog-full-size
verdict: approved
---

# Plan review

The plan covers every ask of the issue: the whole window with no translate and no rounding, scrolling inside with the
content at the top, the safe-area insets on a phone, and the sticky header and footer as for `lg`. Borders for the
insets keep every existing offset valid, which is safer than recomputing three sticky offsets. The column layout departs
from the issue's `content-start` grid on purpose and gives the same top-aligned content; it is recorded as a decision.
Evidence is measured in a browser, not only on class names. A minor fits: a new value of an existing union.

Verdict: approved.
