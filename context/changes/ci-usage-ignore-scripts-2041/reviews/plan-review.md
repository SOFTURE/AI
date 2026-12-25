# Plan review: ci-usage-ignore-scripts-2041

## Findings
- F1 (Warning) A job that only `uses:` a reusable workflow has no steps; the guard must skip it, not fail. Decision:
  only jobs with steps are read.
- F2 (Suggestion) A permission block can be a string (`read-all`, `write-all`). Decision: handle both shapes.
- F3 (Suggestion) `npm install` split over lines with `\` would hide a flag on the next line. Decision: join
  continued lines before matching, as `findUnpinnedNpx` does.

## Verdict
Approved with F1-F3 applied.
