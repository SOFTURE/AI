# Plan: bump-skills-0-51-1

## Approach
One phase: install `@softure-ai/skills@^0.51.1`, run the installer, `state`, `doctor`, the sweep and the audit; check
the `actions/checkout` pins the owner named and replace any Node.js 20 pin left.

## Decisions (auto)
- D1 `actions/checkout` needs no edit: every use in `.github/workflows/` (doctor.yml's `context-doctor` job and
  roadmap-sync.yml included) already pins `3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`; no
  `11d5960a326750d5838078e36cf38b85af677262` (v4.4.0) and no `@v4` is left. `git ls-remote` on
  `https://github.com/actions/checkout.git` confirms the SHA is the `v7.0.1` tag (and `v7`).
- D2 `project` stays unset in `context/workflow.json`, as in earlier skills bumps.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`.
- Done when: manifest, lockfile and the installed package agree on 0.51.1; the installer leaves the managed block of
  `AGENTS.md` unchanged or refreshed; `state` and `doctor` exit 0; the sweep lists nothing incomplete; `doctor --audit`
  is clean; no Node.js 20 checkout pin in `.github/workflows/`; typecheck, lint and tests/repo pass.

## Progress
- [x] Phase 1 (daafe22): skills 0.51.1 installed (manifest, lockfile and node_modules agree); the installer left the
  managed block of AGENTS.md unchanged; `state` left context/state.json unchanged; doctor: context/ contract OK;
  sweep: 0 incomplete; doctor --audit: no high or critical advisory; every `actions/checkout` in
  `.github/workflows/` (40 uses) pins the v7.0.1 SHA, verified with `git ls-remote` against the upstream tag;
  typecheck, lint (language gate included) and tests/repo (1387 passed) pass.
