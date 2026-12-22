---
change_id: marketing-kit-guarded-clip-download
title: "marketing-kit: URL clips download only from public hosts, with a time limit and a size cap"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-s0uzd0
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`prepareFootage` downloads a clip whose `source` is an `http(s)` URL. The README offers the library path to tools and
queue workers, where that URL may come from someone else. The download should reach only public hosts, end within a
time limit and stop at a size cap without holding the whole file in memory. Part of the package review in #1876.

## Context
- `download` in `src/footage/pipeline.ts` calls the injected or global `fetch` once, follows redirects, has no time
  limit and buffers the body before writing it.
- `@softure-ai/security/server` has a guarded download, but its entry also loads the rate-limit and webhook code,
  whose peers are a Postgres stack (`@softure-ai/db`, `drizzle-orm`, `pg`, `pglite`): too heavy for a video CLI.
- The library path takes a `FootageFilm` as it is; only the CLI's schema checks the film's and clips' ids, which name
  files in the build folder and the paid cache.

## Scope
- A clip download in its own module: redirects followed by hand (at most 5), every hop checked (`http`/`https`, no
  credentials, every address of the host public), one time limit for the whole download combined with the caller's
  signal, the body streamed to the `.part` file and refused past a byte cap.
- `FootageRunOptions`: `downloadTimeoutMs`, `maxDownloadBytes`, and a `resolveHost` seam next to `fetch`.
- `prepareFootage` refuses a film or clip id outside the schema's id pattern.
- CHANGELOG, patch version 0.76.1.
- Out of scope: the other download paths of the kit (none take a URL from the film).

## Decisions (auto)
- The public-address rule is a copy of the security module's (RFC 6890 special-purpose ranges, IPv6 only in global
  unicast), with a note to keep the two in step, instead of a dependency that brings a database stack.
- A refused address, a bad scheme, too many redirects and a file over the cap are `input` failures (the URL is wrong,
  a retry gives the same answer); a timeout and a network failure stay `process` (transient).
- Defaults: 10 minutes and 2 GiB, room for a long 4K clip; both are options.
- A host that does not resolve is a `process` failure, as a network failure was before.

## Notes
- frame skipped: the finding names the gap and its fix.
