# Plan review: dependabot-1865

Verdict: approved.

- Scope matches change.md: #1865's 33 updates, a lockfile rebuild and the test updates the new versions need.
- Risk: radix-ui 1.8 to 1.9 changes rendering (submenu `defaultOpen`, popper placement); the parity fixture and
  baselines are regenerated from what the new version draws, and the diffs are looked at before they are accepted.
  satori 0.64 to 0.67 is covered by marketing-kit's og tests; next 16.5.3 and ai 7.1.14 by the full suite and build.
- The lock entries are written by npm (no hand edits of entry content).
