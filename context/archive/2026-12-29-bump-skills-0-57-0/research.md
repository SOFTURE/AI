# Research: bump-skills-0-57-0

## Findings
- 0.57.0 is on npm; `npm install -D @softure-ai/skills@^0.57.0` changes the manifest, the lockfile entry and the
  managed block of `AGENTS.md` (Cockpit issues: an entry with `origin:` is settled at its origin, `doctor --fix
  --write` does both steps).
- `npm install` in this container also rewrote unrelated `dev`/`devOptional` flags in the lockfile.
- `context/foundation/roadmaps/` holds only its README: there is no queued roadmap, so no entry can trigger
  `queued-roadmap-settled-entry`.
- After the install: `doctor` prints `context/ contract OK`; `doctor --fix` (dry run) finds 0 edits; `doctor --sweep
  --json` counts 0 open items; `npx --no softure-skills state` rewrites `context/state.json` with no change.
