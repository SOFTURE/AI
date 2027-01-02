# Plan review: config-check-install

Verdict: approved (auto).

- Scope matches `change.md`: one bin, report only, Node built-ins.
- The dependent-present rule covers `--omit=dev` and `--omit=optional`, the two ways a locked optional package is
  legitimately absent besides the platform.
- The tests name a failing-first case (missing package) and the edge cases (nested placement, negation, libc).
