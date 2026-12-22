# Implementation review: pwa-share-resume-host-cookie

Verdict: approve. The diff matches the plan. On https the route sets and reads only `__Host-softure-pwa-share`
(`Path=/`, `Secure`, no `Domain`), so a cookie planted under the plain name is ignored and its resume gets 403; http
keeps the plain name on the action's path. The cookie is cleared only after `isOwnResume`. README and CHANGELOG 0.11.3
describe both names and the migration of a pending share.
