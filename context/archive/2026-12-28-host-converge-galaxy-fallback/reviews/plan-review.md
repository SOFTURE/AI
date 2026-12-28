# Plan review: host-converge-galaxy-fallback

Verdict: approve, with one fix applied to the plan.

- Does not weaken the check: the pinned git tag, the dependency ranges (enforced by `--offline`), the playbooks and
  every assertion of `converge.sh` stay; only the source of the dependencies changes, and only after Galaxy failed.
- Fix applied: the fallback empties the folder first, so a partial Galaxy install cannot mix with the PyPI copies.
- bash 3.2: plain loop and arithmetic, no arrays; the stubs use `#!/usr/bin/env bash`.
- Lessons: none of `context/foundation/lessons.md` bears on this beyond "a test that fails once is a bug": the
  fallback is not a retry of the test, it is a second source, and every try is logged.
