# Plan review: jobs-manual-schedule-1642

Verdict: approve. A third schedule kind is the smallest change that keeps everything a schedule already gives an
on-demand queue (payload, dedup keys, follow-up runs, state, health hook, panel button). The plan catches the one
non-obvious trap: an on-demand schedule never gets a `jobs.schedules` row from the slot path, so without the upsert in
`runScheduleNow` its successes and failures would silently never be recorded; the upsert stays limited to the new
kind, so a periodic schedule's `last_slot_at` is never pushed past its current slot. Every branch on the kind is
named (`getScheduleSlot`, `getLateness`, the panel row) and the null slot is skipped by both enqueue paths (the worker
round serves the Workers tick too). Watch: the transaction for the upsert must wrap the enqueue the same way
`enqueueScheduledRun` does (`{ ...ctx, db: tx }`), the existing option-error messages in `module.test.ts` change with
the new wording, and the type widening of `everySeconds` must be named in the CHANGELOG's migrate line.
