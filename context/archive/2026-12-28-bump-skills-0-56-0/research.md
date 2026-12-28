# Research: bump-skills-0-56-0

## Findings
- 0.56.0 is on npm; `npm install -D @softure-ai/skills@^0.56.0` changes the manifest, the lockfile entry and the
  managed block of `AGENTS.md` (state written only by roadmap-sync under `cloudState: "action"`, `fetch-depth: 2` for
  the `context-doctor` job, queued roadmap items in `context/backlog/roadmap-<slug>/`, a Performance conventions
  section).
- `npx --no softure-skills doctor` after the install on current master: `context/ contract OK`. No queued roadmap
  (the source is issues), so no `change-outside-active-roadmap`; `context/changes/` holds only its README, since PR
  #2140 archived the last four delivered changes; doctor.yml already checks out with `fetch-depth: 2`.
- No repository test guards that checkout depth yet.
- `npx --no softure-skills state` would rewrite `context/state.json`, which this branch must not commit
  (`state-written-on-branch`).
