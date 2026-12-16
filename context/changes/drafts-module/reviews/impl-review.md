# Implementation review: drafts-module

Verdict: **approved** (auto).

Checked against the plan and issue #1800:
- Every item of "Done when" has a test: versions (drafts.test.ts), supersede (drafts.test.ts, with the database
  refusing a second pending row), approve -> job -> sent / failed (jobs.test.ts), revision with a fake LLM
  (drafts.test.ts, the prompt checked for the first prompt, the current text and the feedback), working-day reminders
  across a weekend and a DST change (working-days.test.ts, jobs.test.ts), a UI test of approve and revise
  (ui.test.tsx).
- Concurrency: writes lock the draft row; inserts take an advisory lock per `(kind, subject_id)`; the send records
  its outcome only `WHERE status = 'approved'`; the send job is deduplicated by draft id.
- Request scope stays in `next/`; actions authorize through the guard before reading the form and take the actor id
  from it; errors leave as codes (`safeError` for unexpected ones); logs carry kinds and error classes only.
- Markup: no raw colours, no inline copy, only classes ui compiles (architecture.test.ts).

Findings fixed during the review:
- Section `aria-label`s duplicated their field labels (two elements named "Ask for a change"); the form sections
  carry none now.
- `sft:gap-6` is not compiled by ui; replaced by `sft:gap-4`.

Accepted limits (README §12): one reminder per draft, no streaming, a failed draft stays failed.
