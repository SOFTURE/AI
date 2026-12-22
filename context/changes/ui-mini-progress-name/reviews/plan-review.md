# Plan review: ui-mini-progress-name

Verdict: approve. The fix is a type-level guarantee with no runtime change for named bars, and the red test is the
typecheck itself (`@ts-expect-error` is unused before the fix). Every caller in the repository is listed and updated.
The Tabs fold-in removes a dangling reference without changing the selected tab's pairing. Patch version is right for
the `^0.3` ranges.
