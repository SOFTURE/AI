---
change_id: marketing-kit-voice-pictures
title: "marketing-kit: pictures planned under a separate voice, and a clip's motion measured"
status: archived
roadmap_item: null
issue: null
branch: claude/marketing-kit-voice-pictures
created: 2026-12-07
updated: 2026-12-07
archived_at: 2026-12-07
---

## Intent
A film whose sound is one separate voice (a voiceover recorded over muted phone clips) gets its pictures cut to that
voice: each stretch (a sentence) shows its clips with the shots changing only where the voice breaks (a sentence's
end, a comma, a pause), at a natural pace, each shot taken from the steadiest part of its clip.

## Context
An adopting app cuts a voiceover reel over muted clips. Its first plan shared each sentence's time between the clips
evenly and took each clip from its start, so the picture changed in the middle of words and often opened on the shaky
first second of a phone clip. The kit had no planner for a separate voice and nothing that tells where a clip is
steady; tags and contact sheets describe a clip as a whole.

## Constraints
- Pure planner, no files; the caller lays the shots over its own voice.
- No shot under the kit's `MIN_CLIP_SECONDS`; every clip a stretch names is shown when the stretch's length allows.
- The motion measure is cheap enough for a shared server: one decode at 10 fps and 64 px wide.

## Decisions (auto)
- Breaks from the words' punctuation and gaps (`sentence`, `phrase`, `word`); the planner tries the strong ones first,
  then any word's edge, then one clip fewer, then plays the clips in turn when their footage is short.
- Change points by dynamic programming: the lengths nearest the even share, a shot past `maxShotSeconds` costs more.
- Steadiness from ffmpeg's frame difference (`tblend` + `signalstats` YAVG), averaged per 0.5 s; no AI call.
- The default pace 1.5 / 2.5 / 4 s (`VOICE_PICTURE_PACE`), overridable per call.

## Notes
- research skipped: the need and the gap are in Context; the measure was tried on a generated clip in the test.
- frame skipped: a new block with a clear consumer.
