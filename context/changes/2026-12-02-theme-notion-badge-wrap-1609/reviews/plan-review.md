# Plan review: theme-notion-badge-wrap-1609

Verdict: approve. A boolean prop that appends one class string meets the issue's ask without a new cva axis, so the
gallery matrix and its baselines do not grow. `wrap-anywhere` is the right choice for a flex child: `break-word` would
leave a long word clipped by `overflow-hidden`. `h-auto min-h-5` keeps a one-line tag at 20 px. Merging before the
caller's `className` keeps the app's override last. Watch: `wrap` must not leak to the DOM, and the upstream delta for
the function body must match the source exactly.
