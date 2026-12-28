# Implementation review: host-converge-galaxy-fallback

Verdict: approve.

- Matches the plan: retry with a doubling wait, then the PyPI fallback into an emptied folder and the offline install;
  `converge.sh` calls the script; D2 (no cache) and D3 (CLI unchanged, no release) kept.
- The check is not weakened: the offline install enforces vps_foundation's declared ranges and fails the job when the
  PyPI copies do not meet them (tested); the pinned git tag, the syntax checks and every converge assertion stay.
- `set -euo pipefail` with the install inside `if`: a failed try does not end the script; pip and the offline install
  end it on failure.
- bash 3.2 and BSD tools: only `[`, arithmetic, `rm -rf`, `sleep`; no GNU-only flags.
- Risk accepted: with Galaxy down the dependency versions are the PyPI bundle's (recent releases within the ranges),
  logged by the install output.
