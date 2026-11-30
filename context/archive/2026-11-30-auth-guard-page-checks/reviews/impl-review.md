# Implementation review: auth-guard-page-checks

Verdict: approve. The diff matches the plan: `createAuthGuard`'s exported doc comment and the file comment now say it
is not an access check (any cookie value passes, the session is never read) and that a layout's check does not cover
its pages; README section 4 says the same and adds "Checking every page" with a ready test, section 12 is extended,
CHANGELOG has an `Unreleased` entry. `findUncheckedPages` (`src/testing/unchecked-pages.ts`, exported from
`@softure-ai/auth/testing`) uses only `node:fs` and `node:path`, maps folders to routes like Next (groups and slots
dropped, private folders skipped), matches `protect` by whole lowercased segments like the guard, strips comments
while keeping string literals, and requires a call (`name(`) for a check and a whole identifier for a component, so
`requireUserLater(` or `PrivacyPageLike` do not count. A failure is a value (`[]` or the list); misuse (a missing
directory, a prefix without `/`) throws, which is a bug in the caller's test. Ten unit tests cover empty, boundary
(segment prefix, case), failure and comment cases; the repository test runs it over the example app's seven
`/account` pages (four call `requireUser`, three mount module pages that check inside) and passes. No runtime code
changed, so a patch release is right. No Polish outside dictionaries; no new dependency.
