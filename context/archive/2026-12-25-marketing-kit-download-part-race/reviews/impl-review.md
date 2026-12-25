# Implementation review: marketing-kit-download-part-race

Verdict: approve.

- The fix matches the measured cause: after a failed `pipeline`, `writeCapped` awaits the file stream's `close`, so
  `rmSync(part)` in `downloadClip` runs once the file exists; every failure path goes through it.
- The regression test is deterministic (open held back 30 ms) and failed before the fix; the original master
  failure ("stops a streamed body at the cap") is the same race.
- `once(output, "close")` cannot hang: a destroyed `fs.WriteStream` always emits `close` (after a failed open too).
- Gates: footage suite 1692 green, ESLint clean, typecheck and language gate (pre-commit) green.
