# Plan review: theme-notion-board-sections-1631

Verdict: approve. Generalising columns to lists keeps the proven cross-container drag path and adds sections without a
second drag model. Owning the open state is required for "folded sections take no drop and are skipped by the
keyboard", and not mounting a folded list makes both true by construction. Keeping the header a droppable of its own
and moving the card only on the drop avoids unmounting the active card. The union keeps every existing
`{ id, label, items }` column valid, so the release is a minor. Watch: branch coverage (>= 90 %) with the new paths,
the slot fixture and the four `gallery.png` baselines regenerated with the pinned Chromium, and the new classes in the
artifact's css.
