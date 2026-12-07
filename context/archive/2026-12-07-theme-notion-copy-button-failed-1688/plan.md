# Plan: theme-notion-copy-button-failed-1688

## Approach
- `CopyButton` keeps one state `idle | copied | failed`; a write that is out of reach or refused becomes `failed`,
  shown for the same two seconds as `copied`, then back to idle. `onCopy(outcome)` after every attempt, `onCopied`
  after a success (kept for existing callers).
- `isIconOnly` hides the text visually (`sr-only`) but keeps it as the button's content, so the name and the polite
  announcement follow the state; default size `icon`.
- `export { toast } from "sonner"` in `src/index.ts`.

## Phases
### Phase 1: failed state, outcome callback and icon-only form (TDD)
- Tests first (red): a rejected write and a missing clipboard say "Copy failed", set `data-copy-state="failed"`, call
  `onCopy("failed")` and not `onCopied`, then go back after two seconds; success calls `onCopy("copied")`; custom
  `failedLabel`; `isIconOnly` renders an `sr-only` live label, default `data-size="icon"`, keeps an app size; the root
  exports `toast` and it is sonner's.
- Copy `copy.failed` in `messages/en.ts` (message-layer test), README (CopyButton section, Copy list, toast line),
  CHANGELOG `## Unreleased`.
- Done when: `npx vitest run themes/theme-notion` and `tests/repo/themes.test.ts` green, typecheck, lint (with the
  language gate) and `npm run build -w @softure-ai/theme-notion` pass.

## Decisions (auto)
- Failed state resets after two seconds like "Copied": the value stays visible beside the button, a lasting error
  would need its own dismissal.
- No hand-copy field: the theme already asks for the value beside the button (issue's adopting app relies on that).
- `toast` re-exported, no new toast component: the themed `Toaster` exists; the gap is the missing function.
- Minor release, taken after PR #1689's 0.57.0 (or as the next free minor when it is still open).

## Progress
- [x] Phase 1: failed state, outcome callback and icon-only form (TDD) — 104f835 (red first: 7 of 12 new or changed tests failed; after: `npx vitest run themes/theme-notion tests/repo` 116 files, 3042 tests green; typecheck, ESLint on theme-notion and the language gate pass; `npm run build` passes)
