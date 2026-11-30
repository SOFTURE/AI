# Plan review: theme-flat-atlas-click-handlers

Verdict: approve. One phase, every criterion has agent-runnable evidence (unit tests in happy-dom, the compiled CSS
test, typecheck, lint, build).

- A `<button>` only when `onClick` is set keeps every existing chip's markup and gives keyboard and focus for free,
  as the issue asks. `type="button"` keeps a chip inside a form from submitting it.
- One delegated handler on the map's inner layer reuses the hover lookup and costs no listener per shape; pins and
  popovers sit outside any `path`, so their clicks are ignored without a special case. The test covers that.
- Warning, accepted: drag-to-pan (#1538) must not end in a country click; the other thread was told.
- Suggestion, accepted: name the `data-*` attributes as styling hooks in the README, which the issue proposes.
