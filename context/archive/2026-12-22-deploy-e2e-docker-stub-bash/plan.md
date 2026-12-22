# Plan: deploy-e2e-docker-stub-bash

## Approach
One phase: reproduce with the stubs run by bash (macOS `/bin/sh`), then fix the stub's argument parsing.

## Phases
### Phase 1: stub reads publish=<port> per argument
- Red: with the stub shebang set to bash locally, "removes a container that publishes port 443" fails as on macOS.
- Fix: `for arg in "$@"; do port="${arg#publish=}"; done`.
- Done when: the e2e-scripts tests pass with the stubs under sh (dash) and under bash.

## Progress
- [x] Phase 1: stub reads publish=<port> per argument (efe1d67; red: with bash stubs 1 failed, as on macOS run 51140686124; after: 7 passed under bash, `npx vitest run tools/deploy/tests/e2e-scripts.test.ts` 38 passed under sh)
