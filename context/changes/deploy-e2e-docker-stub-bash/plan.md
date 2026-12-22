# Plan: deploy-e2e-docker-stub-bash

## Approach
One phase: reproduce with the stubs run by bash (macOS `/bin/sh`), then fix the stub's argument parsing.

## Phases
### Phase 1: stub reads publish=<port> per argument
- Red: with the stub shebang set to bash locally, "removes a container that publishes port 443" fails as on macOS.
- Fix: `for arg in "$@"; do port="${arg#publish=}"; done`.
- Done when: the e2e-scripts tests pass with the stubs under sh (dash) and under bash.

## Progress
