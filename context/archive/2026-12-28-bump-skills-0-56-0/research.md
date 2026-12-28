# Research: bump-skills-0-56-0

## Findings
- 0.56.0 is on npm; `npm install -D @softure-ai/skills@^0.56.0` changes the manifest, the lockfile entry and the
  managed block of `AGENTS.md` (state written only by roadmap-sync under `cloudState: "action"`, `fetch-depth: 2` for
  the `context-doctor` job, queued roadmap items in `context/backlog/roadmap-<slug>/`, a Performance conventions
  section).
- `npx --no softure-skills doctor` after the install: five failures, no `change-outside-active-roadmap` (there is no
  roadmap in the queue, the source is issues):
  - `change-not-archived` for `jobs-change-poll` (stamped `archived`, never moved), `jobs-react-zod-mini`
    (`implemented`), `loading-counters-take-a-nonce` and `marketing-kit-sound-tempo` (`impl_reviewed`);
  - `ci-doctor-checkout-depth` for `.github/workflows/doctor.yml` (the checkout has no `fetch-depth`).
- Each of the four changes is delivered on master: every Progress item is ticked, and the code is there
  (`modules/jobs/src/react/job-status-schema.ts`, the `nonce` prop in `foundation/ui/src/ui/launch-screen.tsx`, `tempo`
  in `tools/marketing-kit/src/footage/sound-effects.ts`); the package versions are well past the ones they shipped in.
  No open pull request or branch carries them.
- `npx --no softure-skills state` would rewrite `context/state.json`, which this branch must not commit
  (`state-written-on-branch`).
