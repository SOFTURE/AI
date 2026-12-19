# Plan review: panel-hold-and-grow

Verdict: approve. Both fields are opt-in; a span without them builds the same filters (every existing panel test keeps
its strings). The grow's ends are exact by construction (scale and offset of the picture at the start, the full frame
at the end), and the ffmpeg cases lock them on real frames. One finding taken: an overlay on a panel reads only the
window, so a grow would pass as still; `findOverlayPanelBox` reads the cover's window (phase 2).
