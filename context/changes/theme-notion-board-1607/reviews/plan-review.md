# Plan review: theme-notion-board-1607

Verdict: approve. Sharing the row contexts keeps `SortableHandle` and `SortableActivator` working on a card without a
second copy, and the split into a client context module and a plain helper module follows the repository's rule for
client modules. Owning the preview of the columns during a drag is the only way the card can show in its target column
before the drop while the app keeps the order. A keyboard model that reads the columns instead of the geometry makes
cross-column moves predictable, skips refusing columns, and is testable without layout; the pointer still uses the
geometry, narrowed to cards. Disabling the droppables of a refusing column (and keeping the origin column) gives the
`accepts` rule one place for pointer and keyboard. The default row layout with its own scroller meets "no sideways
page scroll"; `stack` covers phones. Watch: the `onDragOver` loop after a cross-list move (guard it), and the empty
column's droppable. A minor release fits new exports.
