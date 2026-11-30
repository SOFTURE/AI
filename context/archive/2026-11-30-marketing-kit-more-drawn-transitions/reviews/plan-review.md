# Plan review: marketing-kit-more-drawn-transitions

- Draft against render (Critical, accepted): every new kind runs through the one builder at both sizes; parameters
  are shares of the frame (pixel steps rounded from shares), so the two sizes draw the same picture. Proved by the
  ffmpeg loop over `DRAWN_TRANSITIONS`.
- Last frame is the incoming shot (Critical, accepted): every builder ends on its eased value 1 (no offset, no
  blur, no wash, no turn); the ffmpeg test checks two frames after the transition against the incoming clip.
- Backward compatibility (Warning, accepted): `direction` and `match` are optional and refused on other kinds; an
  EDL without them yields the same filters.
- Coloured fringe (Warning, accepted): `glitch`'s channel split on a uniform frame stays grey; only the light leak is
  tinted, on purpose, and the test says so.
- Verdict: approve.
