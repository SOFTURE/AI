# Plan review: theme-notion-board-section-cards-1677

Verdict: approve. One `DndContext` with kind-filtered collision keeps a single sensor set, the refusing fade and the
announcement plumbing for both cards and sections, and leaves the card path untouched (its droppables are the same,
only the section ones are filtered out for a card drag). Keeping the list key through the drag means the card order
never changes during a section drag. Refusing flat columns is the simplest reading that cannot lose cards; recorded
as a decision. Watch: hooks must stay unconditional in the section view (a non-movable section still calls
`useSortable`, disabled, and spreads nothing, so the DOM of existing boards is unchanged); branch coverage >= 90 %.
