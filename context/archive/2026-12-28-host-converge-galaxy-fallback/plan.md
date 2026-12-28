# Plan: host-converge-galaxy-fallback

## Approach
`install-collections.sh <requirements> <folder>` tries Galaxy up to `HOST_E2E_GALAXY_TRIES` times (default 3),
waiting `HOST_E2E_GALAXY_WAIT` seconds (default 20, doubled each time) between tries. If every try fails, it empties
the folder, installs the `ansible` package's collections into it from PyPI (`pip install --no-deps --target`), and
runs `ansible-galaxy collection install --offline`, which installs the git collection and fails unless every declared
dependency range is met by the folder. `converge.sh` calls it instead of `ansible-galaxy` directly.

## Decisions (auto)
- D1 Option 3 of the research (retry, then PyPI fallback with an offline range check): fixes the outage now and keeps
  Galaxy as the first source, so the job still sees what the CLI sees when Galaxy is up.
- D2 No cache: it would not help today and would mask Galaxy problems.
- D3 The CLI (`softure-host`) is unchanged: issue #2129 asks only for green CI; no package release.

## Phase 1 (tests first)
- `tools/host/tests/install-collections.test.ts`, stubs first on PATH, each test its own temp folder:
  Galaxy succeeds at once (one call, no pip, no sleep); Galaxy fails twice then succeeds (three calls, sleeps 20 and
  40); Galaxy always fails (three calls, then `pip install --no-deps --target <folder> ansible`, then the offline
  install, exit 0); the offline install fails (exit non-zero). Red before phase 2: the script is missing.

## Phase 2 (implementation)
- The script, `converge.sh` calls it, header comments.
- Done when: the test green; typecheck, ESLint and the language gate green; the script run for real in this container
  (Galaxy refused by the proxy) installs the collections and `ansible-playbook --syntax-check` of the three playbooks
  passes; the PR's "host playbooks converge" job green.

## Progress
- [x] Phase 1: `tools/host/tests/install-collections.test.ts` (4 tests: Galaxy at once, two failures then Galaxy,
  PyPI fallback with the offline range check, offline check failing). Red before phase 2: 3 of 4 failed (script
  missing). Commit 627c25f.
- [x] Phase 2: `tools/host/e2e/install-collections.sh`, `converge.sh` calls it. `npx vitest run
  tools/host/tests/install-collections.test.ts`: 4 passed. Real run in this container, where the proxy refuses
  galaxy.ansible.com: three Galaxy tries failed, the fallback installed ansible.posix 2.2.2, community.docker 5.4.1,
  community.general 14.1.0, community.library_inventory_filtering_v1 1.1.5 from PyPI and vps_foundation 1.25.0 from
  git, offline range check passed; `ansible-playbook --syntax-check` of server.yml, app.yml, operator.yml passed with
  that folder. The full converge (docker) runs in the PR's "host playbooks converge" job.
