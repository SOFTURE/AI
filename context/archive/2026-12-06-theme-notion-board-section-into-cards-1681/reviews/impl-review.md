# Implementation review: theme-notion-board-section-into-cards-1681

Verdict: approve. A column of cards opts in by `takesSections` or by its own `acceptsSection` (which also narrows);
without either it refuses sections exactly as in 0.55.0. Only a column that takes the lifted section enables its area
and its card droppables during a section drag, so card drags and section moves between sectioned columns see the same
droppables as before (the 64 earlier Board tests pass untouched). Over a card column the section stays home and a
`board-section-slot` marks the place; entering a card column resets any preview into a sectioned column, so the
section is never shown in two columns. The place follows the pointer (closest card to the pointer, before or after by
the pointer's height), fixed after the Chromium check showed the section's tall rect landing one card too low. The
keyboard walks `0..cards` places and leaves the column left or right like any column. `applyBoardSectionMove` splices
the section's cards into `items` at the clamped index and keeps untouched columns by identity; a target with neither
cards nor sections returns the columns unchanged. Package branch coverage 91.4 % (gate 90 %). No findings.
