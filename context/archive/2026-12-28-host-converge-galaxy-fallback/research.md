# Research: host-converge-galaxy-fallback

## How it works today
- `.github/workflows/ci.yml` job `host-converge` installs `ansible-core` from PyPI, then runs
  `tools/host/e2e/converge.sh`, which runs `ansible-galaxy collection install -r tools/host/ansible/requirements.yml
  -p <tmp>` unless `HOST_E2E_COLLECTIONS` points at a ready folder. No retry, no other source.
- `requirements.yml` pins `softure.vps_foundation` 1.25.0 from git. Its `galaxy.yml` declares community.docker >=3.0.0,
  community.general >=7.0.0, ansible.posix >=1.5.0; community.docker brings community.library_inventory_filtering_v1.
  These are resolved on Galaxy: the 503 hits "finding available api versions" before anything installs.

## Measured (this container, where the proxy refuses galaxy.ansible.com, ansible-core 2.22.1)
- `ansible-galaxy collection install --no-deps -r requirements.yml` installs vps_foundation from git without Galaxy.
- `pip install --no-deps --target <dir> ansible` (the community package on PyPI) puts every bundled collection under
  `<dir>/ansible_collections`: ansible.posix 2.2.2, community.docker 5.4.1, community.general 14.1.0,
  community.library_inventory_filtering_v1 1.1.5. `--no-deps` keeps the installed ansible-core.
- After that, `ansible-galaxy collection install --offline -r requirements.yml -p <dir>` installs vps_foundation and
  resolves its dependencies against the folder ("already installed, skipping"), exit 0. With an empty folder the same
  command fails on the unmet range: the offline install is the range check.

## Options
1. Retry Galaxy with backoff only: does not help an outage of hours (this one lasted from before 04:23 to past 06:10).
2. `actions/cache` of the collections folder: no cache exists yet, so it does not fix today; it also hides Galaxy
   breakage until the key changes.
3. Retry, then fall back to PyPI's `ansible` package for the dependencies plus an offline install that checks the
   ranges. Works now; only used when Galaxy fails.

## What the change touches
- New `tools/host/e2e/install-collections.sh` (retry + fallback), called by `converge.sh`.
- New test `tools/host/tests/install-collections.test.ts` with stubbed `ansible-galaxy`, `python3` and `sleep`.

## Risks
- The fallback's dependency versions are the PyPI package's, not Galaxy's latest; both satisfy the same ranges,
  and the offline install fails the job if they do not.
