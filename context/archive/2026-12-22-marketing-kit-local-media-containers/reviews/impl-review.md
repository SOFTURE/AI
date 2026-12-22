# Implementation review: marketing-kit-local-media-containers

Verdict: approve. Every ffprobe the kit runs on a local file opens it through the `file` protocol only; `probeFile`
reads only `mov` and `matroska`, the audio checks only the listed audio containers, and the measurement pass carries
the same guard. The tests feed a manifest, a concat list and a playlist that name a real segment to every entry
point and see them refused, while the package suite still reads every fixture it makes. README and CHANGELOG name
the lists, the refusal sentences and the one behaviour change (a picture as a recording is `unreadable`).
