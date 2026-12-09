# Implementation review: marketing-kit-overlay-center

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | Plan drift: none; schema, placement, exports, docs and tests are there. | — | — |
| 2 | First clamp used `OVERLAY_MARGIN` inside the zone, so a centre equal to a lower third's own middle moved it 24 px; the identity test caught it. | Warning | Fixed: clamp to the zone itself, where the kinds' own places sit. |
