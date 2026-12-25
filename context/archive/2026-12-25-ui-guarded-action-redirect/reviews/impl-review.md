# Implementation review: ui-guarded-action-redirect

Verdict: approve.

- Acceptance of #2069: an action rejecting with a redirect-shaped error is rethrown, reaches the error boundary (in
  Next.js: `RedirectBoundary`) instead of the form's error state, and nothing is logged; `notFound()`, `forbidden()`,
  `unauthorized()` digests the same; a plain rejection and an error with an unrelated digest still become the
  rejected state and are reported.
- `isNextControlFlowError` reads only a string `digest` with Next's prefixes (D1, D2); no `next` import, so the
  optional peer stays optional. Exported for apps with their own guards; README and CHANGELOG `## 0.3.17` say so.
- Server render unchanged (raw action), so the no-JavaScript post is untouched.
- Gates: typecheck clean, ESLint on `foundation/ui` clean, language gate clean, ui and repository tests green,
  `npm run build -w @softure-ai/ui` green.
