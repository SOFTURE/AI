# Plan review: ui-mini-progress-copy-props

Verdict: approve. Documentation plus a test that fixes today's behaviour, no runtime change. Keeping the entry under
the unpublished 0.3.13 avoids a skipped version. The test asserts both sides (provider ignored, prop honoured), so a
later client part would have to change it on purpose.
