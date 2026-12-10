# Plan review: security-css-what-8-1-0

Verdict: approved. No `css-what` release below 8.1.0 is fixed and every parent pins `^6.1.0`, so an override is
needed; scoping it to `css-select` keeps it from reaching anything else. The ESM-only switch is the one risk, and the
research shows `css-select`'s CommonJS build loads 8.1.0 on the repository's Node and that the four imported names
still exist. The security and seo package tests exercise both in-repo consumers, so they are the evidence; no new test.
