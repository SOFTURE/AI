# Plan review: files-archive-tier

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A restore racing an archive of the same file: the archive can delete the main copy right after a restore answered "already main". | Accepted and documented: the app decides when to archive and restores before work; the package guarantees no byte loss, not a lock across calls. |
| 2 | Warning | Reading the archive copy back doubles the transfer of each move. | Accepted: the check is the safety the owner asked for; R2 egress is free and reads are inside the free tier. |
| 3 | Suggestion | `StoredFile.tier` breaks hand-built `StoredFile` objects in adopting apps' tests. | Accepted: CHANGELOG "Migrate" names it. |
