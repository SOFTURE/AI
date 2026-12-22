# Implementation review: pwa-share-target-cross-site

Verdict: approve. The diff matches the plan. `isFromAnotherSite` is the first statement of `GET` and `POST`, so a
share another site started gets 403 before `getUser`, the fields, the body or the sign-in redirect; the POST body
stays unread. `none`, `same-origin` and a missing header run as before, and the sign-in resume is covered end to end.
README and CHANGELOG 0.11.1 describe the answer; version bumped in package.json, module.json, the module record and
the lockfile.
