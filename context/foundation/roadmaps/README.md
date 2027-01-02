# Queued thematic roadmaps

One roadmap per backlog group (WORKFLOW §5.1): the file name equals the folder name in `context/backlog/`,
and each backlog folder links back here. Only `../roadmap.md` (the main roadmap) is executed; a queued
roadmap becomes the main one only when the owner promotes it (`softure-roadmap --promote <slug>`).
Finished main roadmaps move to `../archive/<YYYY-MM-DD>-roadmap.md`.

Queued: none. The last one, `ci-usage` (`CU-`, the CI minutes savings of issue #2187), became the main roadmap on
2027-01-02 (issue #2190). Before it, `later` (`LT-`) closed on 2026-11-17 with every item done.

Main roadmap: [`ci-usage`](../roadmap.md) (`CU-`, since 2027-01-02); GitHub Issues drive the other work next to it.
The last main roadmap before it, runtime-providers (`RP-`), closed on 2026-11-16.
Archived: [`foundation`](../archive/2026-10-02-roadmap.md),
[`identity`](../archive/2026-10-03-roadmap.md), [`engagement`](../archive/2026-10-03-2-roadmap.md),
[`monetization`](../archive/2026-10-03-3-roadmap.md), [`marketing-kit`](../archive/2026-10-03-4-roadmap.md), [`followups`](../archive/2026-10-04-roadmap.md),
[`blog`](../archive/2026-10-04-2-roadmap.md), [`blog-followups`](../archive/2026-10-05-roadmap.md),
[`deploy`](../archive/2026-10-06-roadmap.md), [`deploy-followups`](../archive/2026-10-06-2-roadmap.md),
[`charts`](../archive/2026-10-07-roadmap.md), [`charts-followups`](../archive/2026-10-07-2-roadmap.md),
[`runtime-providers`](../archive/2026-11-16-roadmap.md), [`later`](../archive/2026-11-17-roadmap.md).

No roadmap carries a FIRE_TRACKER adoption item (owner, 2026-10-03): FIRE_TRACKER adopts the modules in its own
roadmap and sessions. Each roadmap still ends with its own release item.
