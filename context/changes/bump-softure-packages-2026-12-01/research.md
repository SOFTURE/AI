# Research: bump-softure-packages-2026-12-01

## What 0.42.x changes (diff of the published tarballs 0.41.2 and 0.42.1; SOFTURE/SKILLS has no changelog)
- `npx softure-skills doctor --audit` (new `dependency_audit.py`): `npm audit --audit-level=high`, one line per
  package with a high or critical advisory; not part of the default doctor run or the `context-doctor` job.
- `routines/package-updates.md`: a new step 3 audits every dependency nightly and bumps what it finds.
- Managed block (`rules/AGENTS.md`): SOFTURE package gaps are filed through `gh api`, with a coordinator hand-off
  when the repository is out of reach; a cockpit issue is the owner's word for owner-reserved actions; a COCKPIT
  command checks the issue's `author_association` instead of the collaborator-permission path.
- `WORKFLOW.md` §5.2 and §12.1: every roadmap closed before a release is settled by it, not only the newest one.
- Smaller edits in `softure-code-review`, `softure-doctor`, `softure-worktree` (`wt_release.py`) and the installer.

## What it means here
- Upgrade steps: re-run the installer (managed block) and `npx softure-skills state`, then the doctor. Nothing for
  the owner.
- `context/state.json` on master lagged behind `context/changes/`: two open marketing-kit changes are missing from
  `open_changes`. The regeneration lists them; their archive belongs to the sessions that carry them.
- Audit of the lockfile: no advisory at any level.
