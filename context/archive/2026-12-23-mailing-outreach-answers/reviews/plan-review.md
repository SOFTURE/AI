# Plan review: mailing-outreach-answers

Verdict: approve.
- Reusing `follows_id` for the answer keeps every existing follow-up rule (parent sent first, cancel with it, no
  cooldown, erasure cascade) without a second code path; `answers_id` only adds the target and the header.
- The skip rule compares the answered reply with later ones, so the reply being answered never skips its own answer.
- The new columns are nullable with CHECKs, the FK cascades, and the migration says how to roll back.
- Storing a sender address widens personal data: the plan covers access and erasure by that address.
- No version bump: the coordinator releases #2011 to #2014 together; CHANGELOG goes under `## Unreleased`.
