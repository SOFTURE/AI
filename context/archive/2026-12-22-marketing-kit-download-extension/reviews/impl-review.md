# Implementation review: marketing-kit-download-extension

Verdict: approve. `getDownloadPath` keeps only a listed video extension, case-folded, and the name is still the
URL's hash. The ffmpeg test downloads a playlist from a `.m3u8` URL and the probe now refuses it instead of reading
the local segment it names. README and CHANGELOG say what changed and that local paths are the caller's to trust.
