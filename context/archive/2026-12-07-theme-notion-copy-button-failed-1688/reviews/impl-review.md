# Implementation review: theme-notion-copy-button-failed-1688

Verdict: approve. `CopyButton` follows the plan: one `idle | copied | failed` state, a missing clipboard and a
rejected write both end `failed` with the crossed copy icon and `failedLabel`, both reset after two seconds through
the same timer (cleared on unmount and on a new press). `onCopy(outcome)` fires after every press and `onCopied` only
after a success, so 0.56.0 callers keep their behaviour; the native `onCopy` clipboard handler is omitted from the
props, since the name now carries the outcome. `isIconOnly` keeps the live label as `sr-only` content, so the
accessible name equals the announcement without `aria-label`, and an app's `size` wins over the `icon` default.
`data-copied` stays for existing selectors, `data-copy-state` is new. `toast` is re-exported from the plain root
module, so the client-module export rule holds and the identity test proves it is sonner's. README (section, example
with `toast`, Copy list, `Toaster` line) and CHANGELOG `## Unreleased` are written; the message layer lists
`copy.failed`. No gallery case changed, so no visual baseline moves. Minor release: new props and a new export only.
