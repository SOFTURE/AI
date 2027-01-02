# Research: bump-skills-0-58-0

## Findings
- 0.58.0 is on npm; `npm install -D @softure-ai/skills@^0.58.0` changes the manifest, the one lockfile entry and the
  managed block of `AGENTS.md` (Cockpit issues: a re-created later roadmap continues numbering after the highest ID
  in `context/`; an empty queued roadmap is removed with its backlog folder).
- `context/foundation/roadmaps/` holds only its README: no queued roadmap exists, so `queued-roadmap-empty` has
  nothing to find.
- No main roadmap runs (`context/foundation/roadmap.md` is idle) and no archived `## Roadmap handoff` carries a bare
  `done_code`, so no row was marked `done` from a bare `done_code` and none needs `done_code (...; waiting: release)`.
- After the install: `doctor` prints `context/ contract OK`; `doctor --fix` (dry run) finds 0 edits; `doctor --sweep
  --json` counts 0 incomplete items; `doctor --audit` finds no high or critical advisory; `state` rewrites
  `context/state.json` with no change.
