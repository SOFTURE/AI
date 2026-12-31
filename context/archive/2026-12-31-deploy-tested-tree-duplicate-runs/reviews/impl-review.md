# Implementation review: deploy-tested-tree-duplicate-runs

Verdict: approved. The diff of the step is confined to `check_runs`; the two lists (`passed`, `idle`) are emptied per
pattern, so a success under one line of `check-names` never covers a run matched by another line. Every existing test
keeps its answer and message: a name with only skipped runs still reads `is completed (skipped), not a success.`, and a
failed, timed-out, neutral, queued or running run answers at once, before any success is weighed, in either order.
Whole-name comparison (`grep -Fxq -e`) is checked by two tests (another shard; a second name the glob also matches).
The new tests failed on the old step (6 of 13; the 7 "false" cases passed before and after, as they must). bash 3.2:
plain files, `local`, no associative arrays. No finding left open.
