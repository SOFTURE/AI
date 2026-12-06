# Plan review: theme-notion-board-section-into-cards-1681

Verdict: approve. The slot keeps the card list as the app's order (no conversion to sections), which is exactly what
the issue asks for, and the section collision path only gains card droppables for a column that takes the lifted
section, so card drags and section moves between sectioned columns stay as they are. Resetting the section preview
when entering a card column avoids a stale move into a sectioned column. Watch: card droppables of a taking column must
be enabled only while a section is lifted or as before for cards; `applyBoardSectionMove` must keep untouched columns
by identity; the empty-queue drop needs the column area (cards absent) and must land at index 0; branch coverage.
