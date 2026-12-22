# Implementation review: pwa-share-resume-after-provider-sign-in

Verdict: approve. The diff matches the plan. A cross-site `GET` passes only with a well-formed key equal to the
`softure-pwa-share` cookie, which the route sets only on the sign-in redirect of a share that did not come from another
site; the run clears the cookie. A cross-site `POST`, a share without the key and a foreign or forged key keep their
403. The key is reserved at load. README and CHANGELOG 0.11.2 describe the cookie and the exception.
