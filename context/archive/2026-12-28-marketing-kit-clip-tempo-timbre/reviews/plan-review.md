# Plan review: marketing-kit-clip-tempo-timbre

Verdict: approve.

- The test measures what a listener hears (the mix of both channels), not each channel apart.
- The test must fail on the old code: checked by setting the stretch back to rubberband (1.77 dB > 0.3 dB).
- A cached normalized clip made with rubberband must not be reused: the key carries the stretch.
