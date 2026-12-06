# Plan: skills-frontmatter-hash-1684

## Approach
The fix and its red test land upstream (SOFTURE/SKILLS#124, released as 0.44.1). Here one phase moves
`@softure-ai/skills` to ^0.44.1, runs the installer, regenerates `context/state.json` and runs the doctor.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `context/state.json` (when it changes).
- Done when: the installed version is 0.44.1 (manifest, lockfile, npm latest); the installed `frontmatter()` returns
  `Drop it (#296)` for `title: "Drop it (#296)"` and `a#b` for `id: a#b`; `npx softure-skills state` and
  `npx softure-skills doctor` exit 0; `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit`
  clean; typecheck and lint pass. No project code changes, so no new test here (the upstream test covers it).

## Progress
- [x] Phase 1 (ca5d83b): skills 0.44.1 installed (manifest, lockfile, npm latest agree); installed frontmatter() gives `Drop it (#296)`, `a#b`, `a` for `a # note`; state regenerated (no change: no open change carries a `#` title); sweep: 0 incomplete; doctor exit 0; doctor --audit clean; typecheck and lint pass.
