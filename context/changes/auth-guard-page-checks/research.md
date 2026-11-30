# Research: auth-guard-page-checks

## Findings
- `modules/auth/src/proxy/index.ts`: the file comment already says pages and actions still call `requireUser`, and
  README section 4 says "every private page and action still calls `requireUser`: the guard is a convenience, not the
  access check". Neither says that a check in a layout does not cover its pages, which is the mistake the issue
  reports; the exported function's own doc comment (what an editor shows on hover) says nothing about it.
- Next's App Router renders layouts and pages as separate segments. A client navigation sends `Next-Router-State-Tree`
  and the server renders only the segments missing from it, so a crafted RSC request can skip a layout. A layout is
  therefore no place for an access check; every `page`, route handler and server action checks for itself.
- `@softure-ai/auth/next` exports `requireUser` and `requireRole` (redirect / `notFound`). Ready module pages run the
  check inside: auth's `ChangePasswordPage` (`requireUser`) and `InvitationsPage` (`requireRole`), privacy's
  `PrivacyPage`, mcp-access's `McpAccessPage` and OAuth consent page (`requireUser`). The example app mounts three of
  them by re-export (`account/password`, `account/privacy`, `account/mcp`), the other four `/account` pages call
  `requireUser` in their own body.
- `@softure-ai/auth/testing` is the server-only test entry (accounts, fake OIDC and GitHub providers); a file-system
  helper fits there and needs only `node:fs` and `node:path`.
- Root repository tests (`tests/repo/`) import workspace packages through the `@softure-ai/source` condition.

## Risks
- A text check is a heuristic: a call inside a comment, or a check moved into a helper, would mislead it. Comments
  are stripped before matching; a helper that checks is named in `checks`, and a component that checks inside (a
  module page) in `checkedComponents`.
- A session-validating guard would need a database (or an HTTP round trip to the session route) in the proxy for
  every guarded request, on every host including Workers; it still would not cover a page outside `protect`.
