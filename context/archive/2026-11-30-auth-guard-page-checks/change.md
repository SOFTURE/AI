---
change_id: auth-guard-page-checks
title: "auth: make createAuthGuard harder to over-trust (issue #1535)"
status: archived
roadmap_item: null
issue: 1535
branch: claude/project-thread-q9omzs
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
An adopting app must not read `createAuthGuard` as an access check, nor trust one `requireUser()` in a layout to
protect the pages under it. The guard's doc comment and the README say so plainly, and `@softure-ai/auth/testing`
ships a helper an app's test suite calls to list every `page` file under its private paths that does not run the
check itself. Issue #1535 (`pkg: auth`).

## Context
`createAuthGuard` (`@softure-ai/auth/proxy`) checks only that a session cookie is present. Next renders only the
segments the client's router state tree says are missing, so an RSC request carrying any cookie value can render a
page without its layout, and without a check that lives only in that layout.

## Scope
- The guard's doc comments, README (section 4 route guard, section 12 limitations), CHANGELOG `Unreleased`.
- `findUncheckedPages` in `@softure-ai/auth/testing` with unit tests, and a repository test that runs it over the
  example app's private pages.
- Out of scope: a guard mode that validates the session in the proxy (decided in `plan.md`).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the three possible remedies.

## Done
`createAuthGuard` says on its doc comment and in the README that it is not an access check (any session cookie value
passes) and that a `requireUser()` in a layout does not protect the pages under it; new `findUncheckedPages` in
`@softure-ai/auth/testing` lists the private `page` files that do not call the check themselves, with a README test
recipe; a repository test runs it over the example app's `/account` pages. Released as a patch of `@softure-ai/auth`.
