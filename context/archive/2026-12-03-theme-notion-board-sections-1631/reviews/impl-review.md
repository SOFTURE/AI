# Implementation review: theme-notion-board-sections-1631

Verdict: approve. The board now works on lists (a flat column, or one section), so a move between sections takes the
same path as a move between columns, and a board without sections renders exactly as before (every existing slot in
the parity fixture is unchanged; the 22 earlier Board tests pass untouched apart from the app helper). A folded
section mounts no list, so its cards take no drop and the keyboard cannot reach them; its header is a droppable of its
own that lights (`data-over`) and moves the card only on the drop, so the active card never unmounts. Header drops
land at the end in all three cases (folded, open other, own section), each covered by a test. The open state is the
board's, toggled through a functional update, and a click inside a control of the app's header keeps its own action.
`applyBoardColumnsMove` validates the source before moving and keeps untouched columns by identity. Branch coverage of
the package stays above the gate (91.68 %). Note for apps: `BoardColumnData` is a union now, so a spread that sets
`items` must type the flat variant; recorded in the CHANGELOG. No findings.
