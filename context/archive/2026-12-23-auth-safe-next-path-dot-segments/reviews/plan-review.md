# Plan review: auth-safe-next-path-dot-segments

Verdict: approve. The fix closes the gap where it opens (after normalisation) for every caller at once; the red test
uses the issue's own inputs. No API change, so a patch fits the `^0.2` ranges; the release stays with the coordinator.
