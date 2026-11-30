# Plan review: marketing-kit-shared-normalized-clips

Verdict: approve. The key carries everything that changes the normalized picture (format version, bytes, trim, fit,
frame) and nothing that does not, matching the build stamp's own choice on the encoder. Restoring writes the same
stamp the build would, so later steps see no difference. The plan covers the one real hazard, ffmpeg's `-y` writing
through a hard link, by removing the build clip first, and tests it. Lifetime stays with the app, which is right:
only the app knows when a clip is gone. A patch release keeps the deploy package's peer range valid.
