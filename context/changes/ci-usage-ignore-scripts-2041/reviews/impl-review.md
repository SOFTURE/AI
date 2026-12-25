# Implementation review: ci-usage-ignore-scripts-2041

## Against the plan
- Both phases done as planned; plan-review F1 (jobs without steps skipped), F2 (string permissions) and F3 (continued
  lines joined) applied and unit-tested.

## Findings
- I1 (Suggestion) npm still downloads zod for the package's library export; the bin never loads it and no script
  runs. Accepted, as in #1971.
- I2 (Suggestion) `quality-review.yml` installs its CLI and the Agent SDK with scripts on in the `review` job, which
  has a read-only token but the `ANTHROPIC_API_KEY` secret. Outside this guard's rule (token can write); left for its
  own issue if wanted.
- I3 (Suggestion) Composite actions declare no permissions, so the guard cannot read them; none runs `npm install`
  today.

## Verdict
Approve.
