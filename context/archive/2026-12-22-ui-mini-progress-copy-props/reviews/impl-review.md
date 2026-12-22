# Implementation review: ui-mini-progress-copy-props

Verdict: approve. The test renders two bars under a provider that sets `miniProgress.label`: the unnamed one keeps
"Progress", the one with its own `messages` takes the text, so the props-only behaviour is pinned. Both README
sentences and the 0.3.13 CHANGELOG entry say so; the Tabs paragraph now states the `aria-controls` rule. No runtime
change.
