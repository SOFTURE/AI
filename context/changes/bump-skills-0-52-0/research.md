# Research: bump-skills-0-52-0

## Findings
- 0.52.0 is on npm; `npm install -D @softure-ai/skills@^0.52.0` changes only the manifest, the skills entry of the
  lockfile and one line of the managed block of `AGENTS.md` (the `context-doctor` command now reads
  `npx --yes --ignore-scripts --package ...`).
- `npx --no softure-skills doctor --json` after the install: no failures, no notes (no `archive-handoff-missing`, no
  `ci-npx-install-scripts`). `state` leaves `context/state.json` unchanged.
- `.github/workflows/doctor.yml` (job `context-doctor`) runs `npm ci` and `npx --no softure-skills doctor`: the doctor
  comes from the lockfile, no `npx --yes --package` and no `npm_config_ignore_scripts`, so the owner's step 1 has
  nothing to replace there.
- `.github/workflows/roadmap-sync.yml` runs `npx --yes --package "@softure-ai/skills@${version}"` (version read from
  the lockfile) with `npm_config_ignore_scripts: "true"` in the step's `env`: this is the form the owner's step 1
  replaces.
- `tests/repo/ci-workflows.test.ts` guards roadmap-sync.yml (lockfile version, sync pull request, timeouts);
  `findUnpinnedNpx` from `@softure-ai/deploy/testing` is applied today only to the deploy and backup files
  (`tests/repo/pinned-npx.test.ts`).
