# Plan review: dependabot-1869

Verdict: approved.

- Scope matches change.md: one patch bump of satori and the pin test that guards it.
- Risk: a satori release breaking import or rendering (the #254 failure mode); marketing-kit's og tests import satori
  and render the templates, so they cover it.
- The lock change is limited to satori's own entry and the workspace's dependency string; `npm install
  --package-lock-only` confirms npm would write the same lock.
