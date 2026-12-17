# Implementation review: footage-speech-activity

Verdict: approve. The port matches onnxruntime step by step; the segment cutter follows `get_speech_timestamps` (the
pads can never meet, so no merge step is needed); the decode file is removed on success and on failure. Weights ship
with their licence and a script that reproduces them byte for byte. No findings.
