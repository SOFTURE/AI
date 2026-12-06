# Implementation review: theme-notion-board-section-cards-1677

Verdict: approve. A section drag shares the card board's `DndContext`, sensors, refusing fade and announcement
plumbing; the collision detection filters droppables by what is lifted, so a card drag sees exactly the droppables it
saw before (the 47 earlier Board tests pass untouched) and a section drag sees only section sortables and the columns'
section areas. The section keeps its list key through the drag, so the card order never changes while a section moves,
and the fold is carried to the section's new key on the drop. A section that does not move still calls its hooks but
spreads nothing (no ref, no style, no handle), so plain boards render the same DOM and the slot fixture is unchanged.
`applyBoardSectionMove` validates the source, clamps the target index and keeps untouched columns by identity; a
column of cards is never a target, matching the decision in the plan. New tests cover the keyboard path (inside a
column, to the next column, into an empty column, refusing `acceptsSection`, edges, Escape), the pointer path by the
handle with the overlay copy, a drop over a column of cards, the default and app announcements, the handle's name and
instructions, the variants and the helper. Package branch coverage 91.07 % (gate 90 %). Note for apps: the mouse on a
section handle follows the board's sensors (a hold in `row` mode), recorded in the plan's decisions. No findings.
