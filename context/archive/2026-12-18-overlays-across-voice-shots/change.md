---
change_id: overlays-across-voice-shots
title: "marketing-kit: text overlays across the shots under one sentence of a voice"
status: archived
roadmap_item: null
branch: claude/project-thread-zb5mbj
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
An adopting app cuts a voiceover reel as a voice laid under b-roll that changes every 2 s or so. `resolveEdlOverlays`
keeps every overlay but a title inside one shot (`findShotBreak`: another clip ends the shot), so a three-point list on
the voice's words is refused there. A footage film may now name its voice's sentences (`overlayVoiceSentences`, film
seconds) and a text overlay runs on across the cuts between shots inside one sentence.

## Context
- `findShotSpan` walks the cuts after an overlay's segment and stops at the first `findShotBreak`; a hook title, an
  end word and a progress mark already skip it, and every overlay but a punch-in is drawn on the film's whole
  timeline in both the render (`compose.ts`) and the draft (`draft.ts`), so a card crossing a cut does not restart.
- The sentences are given, not read from the words: the app's checks pass caption tokens, the render the transcript's
  words, and only the given spans keep the two decisions equal.

## Scope
- `FootageFilm.overlayVoiceSentences` (type, config schema, config copy), `VOICE_SPANNING_KINDS`,
  `findVoiceCutSentence`, `findOverlayRoomEnd`, the walk in `findShotSpan`; tests; README, CHANGELOG, 0.68.0;
  `tools/deploy` dev range.
- Out of scope: the adopting app's use of it (its own change).

## Decisions (auto)
- Only text cards cross (`VOICE_SPANNING_KINDS`); kinds that point at or zoom the picture stay in one shot.
- Every crossed cut must fall inside the same sentence, more than a frame from its edges; moved captions, panels and a
  split screen still stop it, whatever the sentence.
- The reason of a refusal keeps the shot break and adds the voice's part (`, between sentences of the voice`,
  `, under another sentence of the voice`), so an existing reason reads as before.

## Notes
- research and frame skipped: one walk in one file; read `overlays.ts`, `compose.ts` and `draft.ts` (only a punch-in
  is drawn per segment).

## Done
`overlayVoiceSentences` on a footage film; `VOICE_SPANNING_KINDS`, `findVoiceCutSentence`, `findOverlayRoomEnd`
exported; 0.68.0. Tests: a list across two cuts of one sentence resolved as one overlay, refused at a cut between
sentences and at a cut under a second sentence, picture-bound kinds and a film without sentences kept in one shot,
moved captions, panels and a split screen, a cut within a frame of a sentence's edge, the room an overlay may take.
