# Plan: fix-document-gestures-first-draw

## Approach
`openViewer()` also waits until the fake engine has drawn the page once.

## Decisions (auto)
- D1 Fix the harness, not each test: every test that opens the viewer reads state set by the first draw.

## Phase 1: wait for the first draw (test-first)
- Files: `themes/theme-notion/tests/notion/document-gestures.test.tsx`.
- Done when: with the fake engine's draw delayed by 50 ms, the file fails without the fix (the CI assertion) and
  passes with it; without the delay it passes.

## Progress
- [x] Phase 1 (06a4288): red first: with the fake engine's `renderPage` delayed by 50 ms, `npx vitest run
  themes/theme-notion/tests/notion/document-gestures.test.tsx` failed 3 of 21 (among them the CI assertion
  `expected 1600 to be +0`); with the wait in `openViewer()` 21 of 21 pass, delayed or not. The delay was not kept.
