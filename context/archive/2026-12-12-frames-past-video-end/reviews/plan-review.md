# Plan review: frames-past-video-end

Verdict: approve. The contract the callers already rely on (a result, rejection only on abort) is restored and locked by
tests on both ffmpeg behaviours; the fallback cannot duplicate frames. No findings.
