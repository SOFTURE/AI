---
change_id: marketing-kit-loudness-spans
title: "marketing-kit: a loudness pass measures several spans as one sound, on any audio stream"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-loudness-spans
created: 2026-12-24
updated: 2026-12-24
archived_at: 2026-12-24
---

## Intent
An adopting app measures how loud the speech of each clip is: the integrated loudness over the clip's speech spans
only (without the room between the words), its loudest short-term stretch and its true peak, in one ffmpeg pass, on
the audio stream ffmpeg can decode. `measureSoundLoudness` takes `spans` and `audioStream` for that.

## Context
In 0.81.0 `measureSoundLoudness(step, file, { span })` measures the whole file or one span, always on the first audio
stream (`-map 0:a:0`). A clip's speech is many spans (the voice activity detector's segments); measuring them one by one
loses the gating across them and costs a pass each, and spans under 400 ms have no gating block of their own. A phone
clip whose first stream is spatial audio ffmpeg cannot decode (`FootageProbe.audioStream`) cannot be measured at all.

## Constraints
- Calls without the new options build the same arguments as 0.81.0.
- Tests on synthetic sounds only; they fail without the change.

## Decisions (auto)
- Several spans are joined by `aselect='between(t,a,b)+…',asetpts=N/SR/TB` before `ebur128`, so the pass gates them as
  one sound; one span keeps the `atrim` of 0.81.0.
- `spans: []` answers null without running ffmpeg (nothing to measure); `span` with `spans` is a caller's bug and throws.
- A span that ends at or before its start, starts before 0 or is not a number throws naming its values.

## Notes
- research skipped: the one function and its callers (`resolveSegmentLevels`) are named in Context.
- frame skipped: a missing option of an existing measure, asked for by an adopting app.

## Done
`measureSoundLoudness` and `buildSoundLoudnessArgs` take several spans measured as one sound (`spans`) and the audio
stream to read (`audioStream`); empty spans answer null, invalid spans and `span` with `spans` are refused. Locked by
`loudness-spans.test.ts` (10 tests, 9 fail on 0.81.0); the footage suites pass unchanged (1675 tests). Released as
marketing-kit 0.82.0.
