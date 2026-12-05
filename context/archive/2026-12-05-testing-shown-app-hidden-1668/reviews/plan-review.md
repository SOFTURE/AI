# Plan review: testing-shown-app-hidden-1668

Verdict: approve. The selector matches every HTML shape React's `writeStartSegment` emits with a `hidden` attribute,
including the implied `<tbody>` for a row segment (descendant combinator, not child). The app's own `hidden`
containers have no `S:` id, so they stay reachable, which is the issue's first suggestion. The red test exercises
both the regression (an app field inside `[hidden]`) and the original duplicate in two shapes, so the 0.8.0 guarantee
stays covered. A patch fits: it narrows what 0.8.0 left out by mistake. SVG / MathML segments stay out of scope, as
they were in 0.8.0.
