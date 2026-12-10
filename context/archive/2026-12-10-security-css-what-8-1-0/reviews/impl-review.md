# Implementation review: security-css-what-8-1-0

Verdict: approved. The diff adds one scoped `overrides` entry in `package.json` and changes four lines of
`package-lock.json` (version, `resolved`, `integrity` and `engines` of `css-what`), now 8.1.0, outside the advisories'
range. No other entry moves and there are no flag-only changes; `npm install --package-lock-only` keeps the lockfile as
it is, `npm ci` installs it and `npm ls` reports the override as valid. The security and seo test suites, which cover
both in-repo `node-html-parser` consumers, pass on 8.1.0. No published package's ranges change, so no release.
