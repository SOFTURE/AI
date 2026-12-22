# Plan: deploy-e2e-free-host-ports

## Approach
One phase, tests first: e2e-scripts tests drive a new `free-host-ports.sh` against stub `ss`, `sudo`, `systemctl`,
`kill`, `docker` and `ps` (a state file stands for the listening sockets), then the script and the call from
`start-server.sh`.

## Phases
### Phase 1: free the published host ports
- Tests (`tools/deploy/tests/e2e-scripts.test.ts`): free ports pass untouched; a process on 443 is stopped and the
  run passes; a systemd service on 80 is stopped through its unit; a container publishing 443 is removed; a socket
  unit (pid 1) is stopped by unit and pid 1 never signalled; a holder that stays fails naming it.
- `tools/deploy/e2e/free-host-ports.sh <compose file>`; `start-server.sh` calls it after the image and TLS set-up,
  before sshd.
- Done when: the deploy package tests, typecheck, lint (incl. lint:language) pass.

## Progress
- [x] Phase 1: free the published host ports (96291fe; test stubs without GNU `sed -i` for the macOS run in a follow-up commit; red first: the 7 new e2e-scripts tests failed without the
  script; after: `npx vitest run tools/deploy` 1042 passed, typecheck, ESLint, lint:language and `npm run build` green)
