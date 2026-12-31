# Plan review: marketing-kit-people-detector-faster

Verdict: approved.

- Scope matches change.md: one function of one module, its test, the changelog and the version.
- The constraint is testable and tested the strict way: bits, not a tolerance; the existing ONNX reference test
  (within 0.02) stays as the second, independent oracle.
- The shapes cover what the fast paths can get wrong: channel counts on both sides of a multiple of four, maps too
  small to have inner cells, odd and even sizes at stride 2, a weight offset other than zero, groups.
- Risk left: a JavaScript engine that fuses multiply and add would change both walks alike; V8 does not.
- Warning, accepted: a test cannot see the gain. The measured numbers are in research.md and the changelog; a time
  assertion would be a flaky test on shared runners.
