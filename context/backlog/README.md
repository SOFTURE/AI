# Backlog

Everything planned for "later", and nothing that is in flight (WORKFLOW §5.1 in `@softure-ai/skills`).

## One topic, one place

| Folder | What lives there |
| --- | --- |
| `context/changes/` | only what is being delivered now: the **main** roadmap (`foundation/roadmap.md`), or GitHub Issues while no roadmap runs |
| `context/backlog/roadmap-<slug>/` | prepared entries of a **queued** roadmap (`foundation/roadmaps/roadmap-<slug>.md`), and of the main roadmap until each is taken |
| `context/archive/` | delivered or rejected |

An entry is never in two places, neither as a copy nor as a pointer.

- **Taking an entry:** `git mv context/backlog/roadmap-<slug>/<id>/change.md context/changes/<id>/backlog-input.md`,
  remove the empty folder, then `softure-new <id>` writes the real `change.md`. Relative links in the moved
  file lose one `../`.
- **An entry done or rejected elsewhere:** move it into that change's archive folder as `backlog-input.md`.
- **Loose findings** (deferred review items, ideas without a roadmap) go to `context/backlog/<topic>.md`
  as `- [ ] <date> <source>: <finding> (<severity>) <evidence>`.
- **Gaps and unfinished parts found while delivering a roadmap** became items of the catch-all followups roadmap
  (owner, 2026-10-03), closed on 2026-10-04 ([archive](../foundation/archive/2026-10-04-roadmap.md)). New gaps go to
  the main roadmap's catch-all; the blog roadmap's was blog-followups (owner, 2026-10-03), the main roadmap from
  2026-10-05 until it closed the same day ([archive](../foundation/archive/2026-10-05-roadmap.md)). The deploy
  roadmap's catch-all is `roadmap-deploy-followups/` (`DF-`), created with its first gap; deploy closed on 2026-10-06
  ([archive](../foundation/archive/2026-10-06-roadmap.md)) and deploy-followups, the main roadmap after it, closed the same
  day ([archive](../foundation/archive/2026-10-06-2-roadmap.md)). The charts roadmap's catch-all is
  `roadmap-charts-followups/` (`CF-`), created with its first gap; charts closed on 2026-10-07
  ([archive](../foundation/archive/2026-10-07-roadmap.md)) and charts-followups, the main roadmap after it, closed the same
  day ([archive](../foundation/archive/2026-10-07-2-roadmap.md)). While no main roadmap runs (work on GitHub Issues since
  2026-10-07), a new gap becomes a GitHub issue.
- **Work that is ready but waits only on the owner at the keyboard** (repository secrets, a provider account)
  was an item of the queued roadmap `later` (owner, 2026-10-03), closed on 2026-11-17
  ([archive](../foundation/archive/2026-11-17-roadmap.md)). While no roadmap is queued, such work becomes a GitHub
  issue that names the owner step.

## Queued roadmaps

| Roadmap | Backlog | Waits for |
| --- | --- | --- |
| [`ci-usage`](../foundation/roadmaps/roadmap-ci-usage.md) (`CU-`) | [`roadmap-ci-usage/`](roadmap-ci-usage/README.md) | the owner's word (issue #2187) |

The one before, `later`, closed on 2026-11-17 ([archive](../foundation/archive/2026-11-17-roadmap.md)).
