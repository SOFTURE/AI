# Plan review: codeql-default-setup-stays

Verdict: approve.

- Matches the owner's answer in #2210: default setup stays, the dormant workflow goes; nothing that scans or gates a
  merge changes (the removed workflow never ran: its jobs waited for a variable that was never set).
- Keeps the shared listing that ci.yml and e2e.yml depend on, with its tests.
- The entry is settled at its source after #2211 moves it, as WORKFLOW §8.6 asks, with `state.json` in the same commit.
