# Plan review: marketing-kit-text-ink

Verdict: approve.

- Contract: the measurement runs after `resolveEdlOverlays` and before any drawing in both paths, so the draft and the
  render see the same inks from the same frames. Checked: both hold `clipFiles` and `edl` at that point.
- Safety: a read failure keeps today's look (light) and only logs; split and panel segments are skipped. No change to
  any text that has its own card, and an explicit text colour wins, so existing films with dark pictures render as
  before (light ink).
- Tests: the decision, the area list and the time mapping are pure and covered; one ffmpeg test proves the reader.
- Scope kept: camera zooms are not modelled (noted as a decision); no new dependency.
