# Plan review: theme-notion-page-header-status-1625

Verdict: approve. `ms-auto` on the last item of the existing wrapping row gives exactly what the issue asks (right on
the actions line, right on its own line when it wraps, right when alone) with no breakpoint logic. Adding
`items-center` only when a status is given keeps the no-status markup unchanged, which an existing test pins.
`PageLayout` inherits the prop through its type, so a test there is enough. Watch: the gallery baselines and the slot
fixture must be regenerated with the pinned Chromium, and the new class strings must exist in the artifact's css.
