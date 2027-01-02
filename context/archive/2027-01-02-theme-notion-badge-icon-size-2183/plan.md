# Plan: theme-notion-badge-icon-size-2183

## Approach
- Keep 0.70.0's behaviour: a utility on an icon inside a `Badge` or `Status` (and any child of a component class)
  applies; the badge's own icon size and the other child rules apply only where the icon sets nothing.
- `themes/theme-notion/CHANGELOG.md`: a `## 0.70.1` entry naming the precedence and the migration (remove the icon's
  size utility to keep the badge's size), and the same bullet under 0.70.0's "Migrate".
- `themes/theme-notion/README.md`: one sentence next to the Badge and Status rules.
- `themes/theme-kit/README.md` "Component classes": a child rule (`[&>svg]:size-3`) weighs one element, so a utility
  on the child wins.
- Test `themes/theme-notion/tests/theme-css.test.ts`: with an app's `size-3.5` in the build, the compiled Badge and
  Status icon rules select `>svg` under `:where()` (no class weight) and Tailwind's `.size-3\.5` is emitted, so an
  icon's size wins; a test named for issue 2183.
- Release: theme-notion 0.70.1 (patch, docs and a test), version bumped in the PR.

## Decisions (auto)
- D1 Document, not restore (issue's recommendation, research): consistent with `Button`, no selector trick, no
  second precedence change; an app that relied on the ignored utility removes it.
- D2 No red test: no code behaviour changes. The guard test pins the shipped behaviour and is green on arrival; the
  failing gate was the notes, which the change corrects.
- D3 The NOTION · Design System artifact is not republished: no visual change in the package's components.
- D4 theme-kit README only, no theme-kit release: the text rides its next release.

## Progress
- [x] P1 Docs and guard test: f221dfc. Gates: typecheck 0, lint (ESLint + language) 0, vitest theme-notion + theme-kit + tests/repo 3191 passed, build 0. theme-notion 0.70.1 bumped in the PR.
