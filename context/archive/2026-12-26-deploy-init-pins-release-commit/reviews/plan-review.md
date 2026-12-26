# Plan review: deploy-init-pins-release-commit

Verdict: approved.

- Intent covered: default pin (stamp), explicit master, fallback. Scope matches change.md.
- Stamp source checked against release.yml: build runs on the checked-out tag for push and dispatch alike.
- Evidence named for every criterion (tests, simulated release build); nothing left for the owner.
- Note: verify after the release that the npm tarball carries `dist/release-commit.json` with the tag's commit.
