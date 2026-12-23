# Plan review: core-request-bytes-read-headers

Verdict: approve. The change reuses `requestJson`'s three helpers, so the rules (allow-list, validation before send,
`null` for a missing header, headers on failures that had a response) cannot drift. Overloads keep every existing
caller's shape, and the existing test files stay untouched as the acceptance asks. The tests cover each failure path
that has a response (status, too large, broken body) and the one that has none. Leaving the `connections`
pass-through out is right: that package would have to require the new core version first.
