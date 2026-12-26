# Research: marketing-kit-photo-cover-memory

## Reproduction (cloud container, 4 CPU, Node 22.24, resvg-js 2.6.2)
A `kicker-title` cover with `tone: "auto"` and `textPosition: "auto"` (people passed in) at 1080x1920 plus the same
cover at 540x960, five pairs in one process:
- 12 MP photo: 2006 ms per pair, 1311 MB resident after.
- 1 MP photo: 1333 ms per pair, 1080 MB resident after.

## Where the time goes (CPU profile, 3 pairs + the first cover with people detection)
- `drawText` (text layouts, native resvg): 3252 ms, about 465 ms per cover.
- final drawing (`renderPhotoCover` frame, native): 1848 ms.
- `samplePhoto` 800 ms and `measurePhotoLuminance` 715 ms: the same SVG (black rect + photo layer) drawn twice at the
  same quarter scale (`DETAIL_SAMPLE_SCALE` = `TONE_SAMPLE_SCALE` = 0.25).
- `jpeg-js` about 100 ms per cover; `Buffer.from(image.pixels)` copies the frame a second time.

## Drawings per cover
`textPosition: "auto"` lays the text out at the four positions, then lays the chosen one out again for the final
cover (same placement, same ink when the tone stays light), and `tone: "auto"` may lay it out once more in the dark
ink. Each layout is a full-frame (1080x1920, 8.3 MB) drawing of the text alone (the photo is not in it).

## Text drawing cost
The satori SVG of a kicker and title: 140 ms to draw, 6 ms without its `textShadow` filters: the blur is the cost, not
the frame. The masks are full-frame rects but cost nothing measurable.

## Windowed text drawing
Replacing the root `<svg width height viewBox>` with a window of rows (`viewBox="0 T W H"`, integer `T`) draws the
same pixels, byte for byte (measured on a kicker-title layout: 0 differing bytes, nothing drawn outside the window),
in a frame a third of the size. `Resvg#getBBox()` answers the glyphs' and boxes' bounds without drawing (the shadow
excluded), so a window is that box grown by the shadow's reach.

## resvg-js memory
`Resvg` and `RenderedImage` are N-API classes without `free()`; their native memory goes at the wrapper's collection.
`renderAsync(svg, options)` parses, draws and drops the tree on a libuv thread and answers only the `RenderedImage`,
so the parsed tree and the photo's bytes are gone when it answers. `crop` exists but draws the whole frame first.

## Photo size
The photo is decoded by each drawing that holds it: the quarter-scale sample and the final drawing (once each after
the sample is shared). Pre-scaling it would still decode it once and add a PNG encode and decode, and it changes the
pixels of photos larger than the cover.
