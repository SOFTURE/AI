# Plan review: marketing-kit-drop-pace

Verdict: approve (autonomous).

- Contract: `OverlayLook.typing` stays "types its text in"; the drop pace is a separate optional field, so no typed
  branch in the draft or render changes. Checked every `overlay.typing` read in `draft-overlays.ts` and
  `overlay-html.ts`.
- Cut-off risk: a slow pace on a short overlay would hide the last letters; covered by `fitDropSpeed` and a test with
  a raised pace in the draft.
- Compatibility: overlays without `typing_speed` keep `DROP_LETTER_GAP` / `DROP_LETTER_SECONDS`; existing exact tween
  and ASS assertions stay unchanged.
