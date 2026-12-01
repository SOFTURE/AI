# Plan review: marketing-kit-shrink-draft-memory

Verdict: approve. The fix removes the cause (an overlay input whose first frame is late) instead of raising a limit,
and keeps the expensive canvas work on the window's frames only. The test measures the property that failed (peak
memory) over distinct frames, which a solid colour source would hide (refcounted frames: 85 MB even before the fix).
The draft-vs-render pixel tests guard that the window still lands on the same frames.
