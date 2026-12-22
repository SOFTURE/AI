# Plan: ui-mini-progress-copy-props

## Approach
One phase: a test that pins the props-only copy, then the README and CHANGELOG text.

## Phases
### Phase 1: pin and document
- Test (`foundation/ui/tests/app-components-960.test.tsx`): inside `UiLocaleProvider messages={{ miniProgress: … }}`
  an unnamed bar is still "Progress"; with the same text on its own `messages` prop it takes it.
- README: Locale and Own translation sentences name `MiniProgress`; Tabs paragraph on `aria-controls`.
- CHANGELOG `## 0.3.13`: copy by props, not from the provider.
- Done when: ui tests, typecheck and lint pass.

## Progress
- [x] Phase 1: pin and document (67c2701; `npx vitest run foundation/ui/tests/app-components-960.test.tsx` 25 passed, pre-commit typecheck and lint green)
