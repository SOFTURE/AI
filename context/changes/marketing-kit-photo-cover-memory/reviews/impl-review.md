# Implementation review: marketing-kit-photo-cover-memory

Verdict: approve.

- Covers keep their bytes: 513 compared covers identical, including the result fields (`textBox`, `people.positions`,
  `backdropContrast`), so the window and the shared sample change nothing an app sees.
- The window is only a speed-up: a text drawn up to the window's edge, or nothing in it, is drawn again on the full
  frame, so the fit verdict and its errors are those of the full frame. `getBBox` parses the text SVG with a sync
  `Resvg` (a small tree of glyph paths, no photo) that waits for collection; acceptable.
- Concurrency: the probes and the sample run on the libuv pool at once; `Promise.all` keeps the positions' order, and
  every drawing's failure is answered as a value (`drawText`, `samplePhoto`), so nothing rejects out of the cover.
- One message changes: when the photo layer cannot be drawn and only `tone: "auto"` reads it, the error now says
  "reading the photo's detail failed" (the shared sample) instead of "reading the photo under the text failed". It
  needs a photo `readPhotoInfo` accepts and resvg refuses; no test or app reads the wording. Accepted.
- Not in this change: `findPhotoPeople` (`people.ts`) still draws the photo with a sync `Resvg`; it is a sync public
  function and runs once per photo, so making it async is a change of its own if a measurement asks for it.
- Proposal 3 (pre-scale) stays out (plan D3): the measured peak is one decoded photo, which pre-scaling cannot avoid.
