# Implementation review: theme-notion-back-closes-dialog

Verdict: approved with one fix applied during implementation.

| # | Severity | Finding | Decision |
|---|----------|---------|----------|
| 1 | Critical | React runs a child's effects before its parent's, so a dialog and the confirmation inside it opened in one render pushed the confirmation's entry first; back then closed the dialog under it. | Applied: each root passes its depth down (`BackLayerScope`), the model sorts by depth, and the pushes wait for the end of the commit (a microtask). Covered by a unit test and the nested happy-dom test. |
| 2 | Warning | A window opened and closed before its entry was pushed must neither push nor go back. | Applied: `isScheduled` per layer; a release counts only scheduled entries. Unit test. |
| 3 | Warning | A handler that closes a window and navigates in the same step (a menu row that opens another page, a saved form that opens the saved item) writes its entry before the window's going back runs: the window's entry is no longer current, so it stays behind as an extra back step, or the back undoes the navigation. | Applied: `useAfterWindowClose()` queues the navigation behind the window's going back (its effect runs after every cleanup of the commit). Unit and happy-dom tests. |
| 4 | Suggestion | A controlled parent that ignores `onOpenChange(false)` after back keeps its window open with no entry left. | Accepted: the app chose to keep it open; the next close goes nowhere, which is safe. |

Plan drift: none beyond finding 1 (depth ordering was not in the plan). Tests freeze open, back, nested, close by
Escape, close button, cancel, unmount, opt-out, route change, StrictMode reopen and a jump of several entries.
