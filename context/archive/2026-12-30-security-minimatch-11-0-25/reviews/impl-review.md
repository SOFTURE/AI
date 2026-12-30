# Implementation review: security-minimatch-11-0-25

Verdict: approved. The diff raises one root override and changes three lockfile entries: `minimatch` to 11.0.31,
outside the advisory's range, and the two dependencies its new version requires. No other entry moves and there are
no flag-only changes; `npm ci` installs it and `npm ls` reports one overridden copy. Every consumer is ESLint tooling,
and the full lint run passes on the new version. No published package's ranges change, so no release.
