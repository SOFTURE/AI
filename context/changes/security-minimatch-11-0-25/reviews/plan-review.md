# Plan review: security-minimatch-11-0-25

Verdict: approved. The existing override is what holds `minimatch` at 11.0.10, so raising it is the minimal fix; the
two transitive bumps are required by the new `minimatch` and have no other consumer. Every consumer is ESLint
tooling, so a full `npm run lint` is direct evidence that the new version works; no new test is needed. Scope stays
on the root lockfile, leaving the example app to #2154.
