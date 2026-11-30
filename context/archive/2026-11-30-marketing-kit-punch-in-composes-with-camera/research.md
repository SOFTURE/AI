# Research: marketing-kit-punch-in-composes-with-camera

## Where the scale is drawn

- **Draft** (`draft.ts`): `planFootageDraft` gives each segment `scale`, `endScale`, `camera`, `easeFrames`,
  `isStutter` and its `punches` (frames from the segment's start). `buildPictureFilters` builds one `zoompan`
  expression: the segment's own zoom (`own`: an eased zoom cut, a camera move, Ken Burns, else the still scale) times
  `1 + Σ (scale - 1) * ramp`, with linear ramps. The stutter returns early
  (`if(lt(on,5),1,scale)`) and drops the punches.
- **Render** (`compose.ts`): per segment a `tl.set` of the opening scale (the one picture video) or the video's own
  style, a stutter's two sets, a camera's `fromTo` (`camera.from` to `camera.to` over its move seconds, `none` or
  `power1.out`), an eased zoom cut's `fromTo`, Ken Burns' `fromTo` over the segment. Punch-ins: two `fromTo`s
  (`sine.inOut`) from `scales[segment]` to `scales[segment] * scale` and back. GSAP tweens on one property of one
  element overwrite each other, so a punch-in over a moving scale cannot be a third tween.
- **Picture** (`picture.ts`): bakes a fade's outgoing tail at the zoom the outgoing segment reached; a punch-in ends
  inside its segment, so the tail is unchanged.

## Composition per case

| Segment's own zoom | Starting scale | Moves? | Render today with a punch-in |
| --- | --- | --- | --- |
| none, zoom cut after its ease | `scales[i]` | no | tweens from `scales[i]`: right |
| camera still framing (incl. `from` = `to` = 1) | `camera.from` | no | the same tweens are right; refused only by the check |
| stutter (with or without a framing) | `STUTTER_SCALE` or `camera.from` after 5 frames | no, after its wide frames | right once the punch-in starts after the wide frames |
| camera move (push, pull, settle) | `camera.from` | yes | needs the product of both every frame |
| Ken Burns | `scales[i]` to `scales[i] * kb` | yes, linear over the segment | needs the product too |

For a moving zoom the render writes the product frame by frame (`tl.set` at each film frame of the move and the
punch-ins, at the frame's time floored to the millisecond, so the capture's seek at `f / 30` always passes it), in
place of the move's and the punch-ins' tweens. HyperFrames captures frame by frame, so the sets are exact at every
captured frame; the draft's `zoompan` gives the same product per frame.

## Risks

- The draft's punch ramps are linear, the render's `sine.inOut` (as today): they match at the hold and outside the
  punch-in, differ inside its 0.15-0.3 s rise and fall. Unchanged by this change.
- A composed peak past 1.6 shows the source's pixels: the punch-in's scale is lowered to keep the peak at 1.6.
- A punch-in inside a stutter's wide frames: the stutter's second `tl.set` would cut the rise; refused, as a punch-in
  inside a zoom cut's ease is.
