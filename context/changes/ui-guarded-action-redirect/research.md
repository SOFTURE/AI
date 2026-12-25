# Research: ui-guarded-action-redirect

## The guard
- `foundation/ui/src/ui/guarded-action-state.ts`: `guardFormAction` wraps the action in `try`/`catch`; every error
  goes to `console.error` and `onRejected`. `useGuardedActionState` uses it in the browser only.

## What Next.js throws (next 16.5.3 in the tree)
- `isRedirectError` (`next/dist/client/components/redirect-error.js`): an object with a string `digest`
  `NEXT_REDIRECT;<replace|push>;<url>;<status>;` (the url may itself hold `;`), status one of the redirect codes.
- `isHTTPAccessFallbackError` (`.../http-access-fallback/http-access-fallback.js`): digest
  `NEXT_HTTP_ERROR_FALLBACK;<404|403|401>`.
- `unstable_rethrow` also rethrows postpone and dynamic-usage errors, which are server-only; the guard runs only in
  the browser, so redirects and HTTP fallbacks are the ones that reach it.
- Importing `next/navigation` from the root of `ui` would make `next` a hard dependency of every consumer (the peer
  is optional), so the check reads the digest itself.

## Effect of rethrowing
- Without the guard, `useActionState` rethrows the rejection during render; Next's `RedirectBoundary` /
  `HTTPAccessFallbackBoundary` catch it. Rethrowing from the wrapper restores exactly that path.
