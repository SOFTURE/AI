# Plan review: theme-notion-sidebar-closes-on-link

Verdict: approved (auto).

- Scope matches `change.md`: both parts of #2075, no `next` import, #2035 behaviour kept (the new comparison only
  changes links to the exact current URL).
- Red tests first cover both reported steps (current-page link with the click prevented and with a replacing router).
- D2 (hash included) is stricter than the issue's wording but matches what routers do; recorded.
- D3 keeps the order the #2035 fix relies on (press noted in capture before the sheet closes).
- Risk of closing a menu an app wanted open is covered by the opt-out prop and a CHANGELOG line.
