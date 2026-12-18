# Implementation review: footage-study-frame

Verdict: approve. The option is read once where the frame was; invalid frames stop before the build folder is made;
the tests check the real sizes with ffprobe and the two cache entries. A 9:16 frame narrower than about 100 px fails
in the blur fill's box blur, which the default 540 px never reaches. No findings.
