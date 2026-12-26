# Implementation review: db-request-scope-external-2083

Verdict: approved (auto).

- `createRequestScope(cache)` keeps the #2049 contract (same map in a render, new map per render, null outside); the
  default finder is the same factory over the package's own `cache`, so bundled builds see no change.
- The warning reads `globalThis.process?.env`, so a runtime without `process` does not throw, and fires once, only in
  a Next.js server on React's client build (checked by the build's own internals key, as measured in the issue).
- The fixture proves the failure mode directly: a finder over React's client `cache` inside a real RSC render answers
  `null`; the same render with the server `cache` shares one store.
- Example page shows nothing (numbers are attributes), so no copy enters the message dictionaries; it is
  `force-dynamic`, so the second visit is a second render.
- README covers the vps build and auth's `getCurrentUser` (ask 4); CHANGELOG `## 0.1.22`; package-lock version bumped
  with the package.
