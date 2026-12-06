# Implementation review: skills-frontmatter-hash-1684

Verdict: approved. Diff: the `@softure-ai/skills` range and lockfile entry only (the installer left the managed
block of `AGENTS.md` unchanged; `context/state.json` regenerated with no change). The installed parser was checked
directly on the issue's cases. No project code changed; doctor exit 0, audit clean, typecheck and lint green.
