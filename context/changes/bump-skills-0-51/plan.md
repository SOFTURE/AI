# Plan: bump-skills-0-51

## Approach
One phase: install `@softure-ai/skills@^0.51.0`, run the installer, `state`, `doctor`, the sweep and the audit; check
the owner's three follow-up steps against the repository and apply what applies.

## Decisions (auto)
- D1 `migrations` stays `null` in `context/workflow.json`: a valid value, the doctor reports no `workflow-shape`.
- D2 `actions/checkout` is not changed. The owner's step replaces `actions/checkout@v4` in `roadmap-sync.yml` and the
  `context-doctor` job; neither uses `@v4`: both already pin
  `3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1` (Dependabot keeps it current). Moving them to the v4.4.0 SHA
  (`11d5960a326750d5838078e36cf38b85af677262`, checked with `git ls-remote` against the upstream tag) would downgrade
  a pin that already meets the step's goal.
- D3 `doctor.yml` runs `npm ci` before the doctor, so its step becomes the project form `npx --no softure-skills doctor`;
  `roadmap-sync.yml` already uses the CI form `npx --yes --package "@softure-ai/skills@${version}"`.
- D4 `project` stays unset in `context/workflow.json`, as in earlier skills bumps.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer's managed block), `.github/workflows/doctor.yml`,
  `tests/repo/ci-workflows.test.ts`.
- Done when: manifest, lockfile and npm latest agree on 0.51.0; `doctor` exits 0; the sweep lists nothing incomplete;
  `doctor --audit` is clean; `git grep` finds no bare `npx softure-skills` outside the archive; typecheck, lint, build
  and `tests/repo` pass.

## Progress
- [x] Phase 1 (2cb64ba): skills 0.51.0 installed (manifest, lockfile, npm latest agree); the installer replaced bare
  `npx softure-skills` in the managed block of AGENTS.md; `state` left context/state.json unchanged; doctor exit 0,
  no `workflow-shape` (`migrations: null`); sweep: 0 incomplete; doctor --audit: no high or critical advisory;
  `doctor.yml` runs `npx --no softure-skills doctor` and its repository test follows; `git grep` finds no other bare
  call; typecheck, lint (language gate included) and tests/repo (1375 passed, deploy-workflows after installing
  openssh-client in the container) pass.
