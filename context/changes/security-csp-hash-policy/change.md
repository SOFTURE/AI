---
change_id: security-csp-hash-policy
title: "security/csp: a hash-based policy for prerendered pages (no nonce)"
status: impl_reviewed
roadmap_item: null
issue: 1968
branch: claude/project-thread-eyubh7
created: 2026-12-23
updated: 2026-12-23
---

## Intent
An app builds the same Content-Security-Policy for a prerendered page (static, ISR, the 404) as for a request-rendered
one, without a nonce: `script-src` trusts the page's inline scripts by their SHA-256 hashes, which the package computes
from the exact HTML.

## Context
- `buildContentSecurityPolicy` always takes and checks a nonce. An adopting app builds its hash policy with a placeholder
  nonce dropped by `replace: ["script-src"]`, and carries its own inline-script hashing (issue #1968).
- A prerendered document is built without a request, so it has no per-request nonce.

## Constraints
- Nonce path unchanged (same output for the same options). Edge-safe: `/csp` keeps to Web APIs (Web Crypto).
- Patch release (dependents pin `^0.2.x`); the coordinator releases. Public text neutral.

## Notes
- frame skipped: the issue names the gap, the workaround and the wanted API.
