---
change_id: mailing-role-addresses
title: "mailing: verifyAddress flags role and placeholder addresses"
status: archived
roadmap_item: null
issue: 1837
branch: claude/project-thread-6j7xb7
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
`verifyAddress` tells an app that an address is a role or function mailbox (data protection, legal, technical,
no-reply) that must not get a one-to-one sales mail, and that an address is a placeholder copied from a page template.
An app that ranks several addresses of one business can ask `isRoleAddress` without a network call. Issue #1837.

## Context
- An adopting app collects contact addresses from public business pages and keeps its own regex for `iod@`, `rodo@`,
  `abuse@`, `noreply@` and template addresses such as `example@` or `name@domain.com`.
- Generic contact addresses (`info@`, `contact@`, `office@`, `biuro@`) stay allowed: for a small business they are the
  right first contact.

## Scope
- New findings `role` (status `risky`) and `placeholder` (status `undeliverable`) in `verifyAddress`.
- `DEFAULT_ROLE_LOCAL_PARTS`, `DEFAULT_PLACEHOLDER_LOCAL_PARTS`, `DEFAULT_PLACEHOLDER_DOMAINS`; options
  `roleLocalParts`, `placeholderLocalParts`, `placeholderDomains`.
- Exported `isRoleAddress(address, options?)` and `isPlaceholderAddress(address, options?)`, no network.
- README, CHANGELOG (`## Unreleased`).
- Out of scope: the version bump (the release pull request does it), a maintained external list.

## Notes
- research and frame skipped: the gap and the lists are given in the issue; the shape mirrors `disposableDomains`.

## Decisions (auto)
- The placeholder check runs right after syntax, before DNS: a template address is never a real lead and needs no
  lookup. The role check runs after the DNS and disposable checks and before the probe: an address that takes no mail
  stays `undeliverable`, and a role mailbox is not probed (it says nothing new and costs a connection).
- RFC 2606 domains (`example.org`, `example.com`) are not placeholder domains by default: apps and tests use them as
  real-looking fixtures. `placeholderDomains` lets an app add them.
- A `+tag` suffix is ignored when matching a local part (`noreply+42@` is a role address).

## Done
`verifyAddress` answers `placeholder` (undeliverable, before DNS) and `role` (risky, after disposable, no probe);
`isRoleAddress`, `isPlaceholderAddress` and three default lists with options that replace them, exported from
`/deliverability`. Every earlier verdict is unchanged (the existing cases pass as they were). README and CHANGELOG;
the version ships with the next mailing release.
