---
change_id: theme-notion-filter-chip-touch-1610
verdict: approved
---

# Implementation review

Reviewed the branch against plan.md (master 07cf64a).

- Phase 1 (90ccb0f): `size="touch"` on `FilterChip` and `FilterChipAdd` adds `max-md:h-touch-target max-md:px-3`
  after the pill class and sets `data-size="touch"`, as `TabBar` does. `cn` keeps `h-6` next to the `max-md` variant,
  so the pill is 44 px below `md` and 24 px from `md` up, which the Chromium measurement confirms. The default output is
  byte-identical, so `notion-slots.json` and the gallery baselines do not move. Both branches of the new prop are
  covered by tests on each pill.
- Phase 2: the artifact (v123-124) patches the two pills by their `data-slot` and adds the one missing css rule.
- Gates: FilterChip tests 12 passed; `npx vitest run themes/theme-notion tests/repo` 2581 passed (the deploy workflow
  test needed `openssh-client` in the container); `npm run typecheck`, ESLint, `npm run lint:language`,
  `npm run build` pass.
