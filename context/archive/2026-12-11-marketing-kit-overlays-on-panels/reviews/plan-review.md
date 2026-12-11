# Plan review: marketing-kit-overlays-on-panels

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | The kinds size their type by `frame.width / 1080`; placing in a panel as the frame would shrink the type. | Critical | Accepted: `Placement.typeScale` carries the film's scale, the panel is only the room. |
| 2 | A panel that moves under a still card would leave it behind. | Warning | Accepted: refused when the panel's window changes on any frame the overlay shows. |
| 3 | A fitted place card measured again in the centred span would wrap to two lines. | Warning | Accepted: a fitted card is measured once, across the whole room. |
