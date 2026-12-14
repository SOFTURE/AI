# Implementation review: dependabot-1774

Verdict: approved.

- The diff over #1774 is the lockfile, one added devDependency in deploy (`http-message-sig`) and three test files.
  No source file shipped by a package changed.
- The lock is written by npm (no hand-edited entries); flag fields are unchanged apart from three new optional entries
  npm adds for the new versions.
- The test changes follow documented behaviour of the new versions (lefthook's output indent, web-bot-auth 0.3's
  Signature-Agent rules); each still asserts what it asserted before: the gates lefthook runs, and a signature the
  reference library verifies over the expected agent.
- The gates and the full suite pass (see plan.md Progress).
