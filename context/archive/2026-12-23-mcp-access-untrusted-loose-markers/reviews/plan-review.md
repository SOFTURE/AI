# Plan review: mcp-access-untrusted-loose-markers

Verdict: approve. The tests cover every row of the issue's table and the two "stays unchanged" cases the issue asks
for. Round brackets as the defused form are visible to a model, unlike the old joiner, and are outside the look-alike
set, so defusing is idempotent. Bounded gaps answer the regex-complexity risk; the timing test guards it. The public
API is unchanged; the defused text differs, which the CHANGELOG states. No bump here is right for a batch release.
