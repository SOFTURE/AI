---
change_id: skills-frontmatter-hash-1684
title: "Keep '#' inside quoted front matter values in context/state.json (issue #1684)"
status: archived
roadmap_item: null
issue: 1684
branch: claude/project-thread-btzxdk
created: 2026-12-06
updated: 2026-12-06
archived_at: 2026-12-06
---

## Intent
A `change.md` title with an issue reference (`"... (#296)"`) reaches `context/state.json` whole. The parser lives in
`@softure-ai/skills` (`softure-doctor/scripts/context_state.py`), so it is fixed there and released, and this
repository moves to that release.

## Context
Issue #1684 (labels `bug`), filed here because the skills repository was out of reach of the session that found it.
Upstream: SOFTURE/SKILLS#123, fixed in SOFTURE/SKILLS#124 (merge `d07ec2a`), released as `@softure-ai/skills`
0.44.1 on npm.

## Constraints
- No SOFTURE package code changes in this repository: the fix lives upstream; here only the dependency moves.
- No deploy.

## Notes
- research skipped: the issue names the exact line, the regex and the expected values; the upstream pull request
  carries the red test (`tests/test_frontmatter_values.py`, 4 of 8 red before the fix).
- frame skipped: no product question.

## Decisions (auto)
- Fix upstream and bump, not a local patch of `node_modules`: the installer restores the package on every install.
- Patch release 0.44.1: a bug fix with no schema or contract change.

## Done
- Upstream: SOFTURE/SKILLS#123 filed and fixed in SOFTURE/SKILLS#124 (merge `d07ec2a`): a quoted front matter value
  keeps `#`, an unquoted value is cut only at a whitespace-led comment; 8 tests, 4 red before the fix.
- `@softure-ai/skills` 0.44.1 published to npm (auto-release, then release.yml green).
- Here `@softure-ai/skills` ^0.44.0 to ^0.44.1 (manifest and lock); state regenerated, doctor exit 0, audit clean,
  typecheck and lint pass.
