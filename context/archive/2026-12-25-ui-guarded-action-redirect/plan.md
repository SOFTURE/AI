# Plan: ui-guarded-action-redirect

## Approach
In `guarded-action-state.ts` add `isNextControlFlowError(error)` (digest starts with `NEXT_REDIRECT;` or
`NEXT_HTTP_ERROR_FALLBACK;`) and rethrow such errors from `guardFormAction` before reporting. Export the check from
the root index for apps that write their own guards. README and CHANGELOG (`## 0.3.17`, bump in this PR).

## Decisions (auto)
- D1 Digest prefix check, no `next` import (the issue's second option): `ui` keeps `next` optional.
- D2 Prefix match (`NEXT_REDIRECT;`, `NEXT_HTTP_ERROR_FALLBACK;`) rather than copying Next's full parse: a stricter
  copy could drift from Next and swallow a redirect again; a false positive needs an app error with a Next digest.
- D3 Version 0.3.17 in this PR (patch: packages peer on `^0.3.x`); no other package needs a range change.

## Phase 1 (red test first)
- `tests/guarded-action-state.test.tsx`: `guardFormAction` rethrows a redirect-shaped error
  (`digest: "NEXT_REDIRECT;replace;/home;307;"`) and an HTTP fallback (`NEXT_HTTP_ERROR_FALLBACK;404`) without
  calling `onRejected` or `console.error`; a plain rejection and an error with an unrelated digest still become the
  rejected state; in the hook, a redirect reaches an error boundary instead of the form's error state;
  `isNextControlFlowError` cases (non-object, missing or non-string digest).
- Implement, export, README, CHANGELOG, version.
- Done when: ui suite, typecheck, lint (incl. language gate), ui build green.

## Risks and rollback
- Behaviour changes only for errors carrying Next's digests. Rollback: revert the PR.

## Progress
- [x] Phase 1 (3d237c5): red first (6 new tests failed: no export, the redirect reached the form's error state), then green.
  ui guard suite 12 passed; ui + repository tests 1934 (deploy-workflows after installing openssh-client); typecheck,
  ESLint, language gate clean; ui build 8.2 kB gzip. Version 0.3.17 in this PR.
