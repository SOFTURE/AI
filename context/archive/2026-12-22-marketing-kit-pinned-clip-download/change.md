---
change_id: marketing-kit-pinned-clip-download
title: "marketing-kit: the clip download checks the address it connects to"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-s0uzd0
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
0.76.1 checks a clip URL's host before the request, then the global `fetch` resolves the host again when it
connects. The address that is checked should be the address that is connected to. Part of the package review in #1876.

## Context
- `downloadClip` (`src/footage/download.ts`, 0.76.1) checks each hop with `resolveHost`, then calls `options.fetch`
  or the global `fetch`.
- `@softure-ai/security/server` pins the check inside the socket's `lookup` (`guardLookup`, `createPinnedTransport`);
  its server entry stays too heavy for this CLI (see the 0.76.1 change).

## Scope
- Without a caller's `fetch`, hops are sent through `node:http`/`node:https` with `agent: false` and a `lookup` that
  resolves with `resolveHost` and refuses a host with any address that is not public; the refusal is the same
  `input` failure as the check before the request.
- A caller's `fetch` stays the transport when given (the check before the request still runs).
- README note, CHANGELOG, patch version 0.76.2.

## Decisions (auto)
- No new option: the connect-time lookup uses the same `resolveHost`, so a test that answers it differently on the
  second call reproduces a host whose address changes between the two lookups.
- `agent: false`: one socket per hop, never a pooled one that skipped the lookup; a clip download is a few requests.
- No `accept-encoding` is sent, so the body arrives as stored (video), as `fetch` would decode it anyway.

## Notes
- research skipped: the 0.76.1 change's research covers the download and the security module's pinned transport,
  read again for this change.
- frame skipped: the finding names the gap and its fix.
