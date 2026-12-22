---
change_id: backup-future-dated-key
title: "backup: restore and verify ignore a copy dated in the future"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-8e7zjx
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`restore`, `fetch` and `verify` pick the newest off-site copy by the time in its object name. A name dated in the
future always wins, so verify would keep checking that one object and a default restore would load it, while the
real nightly copies are never picked again. The newest copy has to be the newest one that is not dated after now.

## Context
- `selectNewestKey` (`src/offsite/objects.ts`) takes the largest time in the name with no upper bound.
- `resolveKey` (`src/offsite/restore.ts`) lists the prefix and calls it; `restoreBackup`, `fetchBackup` and
  `verifyBackup` use it. Names carry UTC times (deploy's `db-<UTC>Z.dump`, `data-<UTC yyyymmdd-hhmmss>.tar.gz`).
- `verifyBackup` computes `ageHours` and refuses only an age above the maximum; a negative age passes.

## Scope
- `selectNewestKey` takes an optional `notAfter`; keys dated later are skipped.
- `resolveKey` passes now plus a clock-skew allowance (5 minutes) when it picks the newest; a key named explicitly by
  the operator is taken as named.
- `restoreBackup`, `fetchBackup` and `verifyBackup` pass their `now` (fetch gets an optional one) to `resolveKey`, so
  verify's age check can no longer see a negative age beyond the allowance.
- Tests, CHANGELOG 0.1.5, version bump, the example workflow's pin.
- Out of scope: cross-checking the chosen key against an independently recorded run (a design change; the run record
  lives in the app's database, which a restore cannot assume is reachable).

## Decisions (auto)
- Skew allowance 5 minutes: names are written by the server's clock at backup time; a larger window keeps a slow
  operator clock working without letting a far-future name through.
- `resolveKey` gets an optional trailing `now` rather than an options object: it is exported, and a fifth optional
  parameter keeps every caller compiling; restore and verify already carry `now`.
- Patch release (0.1.5): no API break, and a minor would leave `^0.1` ranges behind.

## Notes
- research skipped: the defect and its fix are local to two functions read in full before the plan; names are UTC
  (checked in deploy's README and CHANGELOG).
- frame skipped: the problem is a concrete defect in existing behaviour.
