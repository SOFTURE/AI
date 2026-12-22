# Plan review: speech-input-formats

Verdict: approve. Two input options on one ffmpeg call; every listed container decodes as before, so existing callers
see no change for supported media. The real-ffmpeg tests prove both the allowed and the refused path; they skip where
ffmpeg is missing, as the existing ones do. No new dependency.
