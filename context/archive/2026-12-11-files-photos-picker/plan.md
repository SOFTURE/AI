# Plan: files-photos-picker

## Approach
A small fetch-based client (`photos-picker.ts`): each call carries the bearer token, a time limit, and narrows Google's
JSON with zod; refusals map to `files.picker_*` codes (401 a refused token, 404 a gone session, a 400
`FAILED_PRECONDITION` a session not picked yet, anything else `files.picker_failed`). `savePickedMediaItem`
(`photos-picker-save.ts`) checks a video is `READY`, GETs `baseUrl=dv` or `=d` with `redirect: "manual"`, checks every
hop against `isAllowedMediaUrl` (https on `*.googleusercontent.com` by default) before sending the token, and streams
the answer into `saveFile` (cap, quota, dedupe, expiry). A base URL answering 403, 404 or 410 is `files.picker_url_expired`:
the caller lists the session again. A fake Picker answers the same API over `fetch` or a loopback server with a picker
page.

## Phases
1. **Client, save, fake, tests (test-after).** `photos-picker.test.ts` against the fake: session create, poll, expiry,
   delete (a gone one counts), the item cap, refused token, server error, timeout, broken connection, unreadable
   answers; the paged listing with metadata, Google's numbers as strings, not picked yet, the 2000 cap; the save of a
   video and a photo with the token, a video processing and failed, an expired base URL refreshed by a new listing,
   refused statuses, redirects kept to Google's hosts, a body cut off, a timeout mid-body, the save's own refusals, a
   storage failure propagating; the served fake picked from its page over real HTTP.
2. **Docs and version.** README (what it provides, usage, testing), CHANGELOG, 0.12.0.

## Done when
- The new tests pass; the files suite, typecheck, ESLint and the language gate green; the new source files at full line
  coverage.

## Progress
- [x] 1 Client, save, fake, tests (`photos-picker.test.ts` 25 green; photos-picker.ts and photos-picker-save.ts 100 %
  lines, the save 100 % branches)
- [x] 2 Docs and version (README, CHANGELOG, 0.12.0)

## Decisions (auto)
- Its own download path instead of `saveFileFromUrl`: the guarded download sends no headers, and the base URLs are
  Google's, so the host rule is a fixed allow-list rather than the SSRF guard.
- Redirects followed by hand: `fetch` would carry the token to wherever a redirect points.
- A video not `READY` is refused before any request, so a caller polls without spending download quota.
