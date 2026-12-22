# Plan review: marketing-kit-render-audio-guard

Verdict: approve. The argument tests fail today and pin the guard right before each user file's `-i`; the ffmpeg
test shows a concat list as music fails at the music step instead of reading what it names. The speech and the
normalized clips are the kit's own files and stay as they are.
