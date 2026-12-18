# Plan review: overlays-across-voice-shots

Verdict: approve. Without `overlayVoiceSentences` the walk is the one before (every existing test keeps its reason);
the field is opt-in per film, so no other caller changes. The only overlays drawn per segment are punch-ins, which stay
out of the new rule. No findings.
