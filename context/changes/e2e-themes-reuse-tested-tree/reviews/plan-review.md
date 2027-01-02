# Plan review: e2e-themes-reuse-tested-tree

Verdict: approved (auto).

- Reuses CU-1's mechanism (one script, one step name, one env switch) and extends its match instead of adding a
  second one, as the roadmap asks.
- The content match is sound: a pull request run covers T on top of P; requiring P ≈ green base and T ≈ HEAD under
  the workflow's own filter keeps "green on master = tested" for these workflows. ci.yml's behaviour stays a tree
  identity (no filter), so CU-1's guarantee for the release gate is unchanged.
- Nothing before a merge is lost: pull request runs keep every job; themes gets no extra job on pull requests.
- No security scan or deploy gate is touched; the release gate reads ci.yml only.
- Minutes: before from the #2187 report; after is an estimate, measured at the next check (#2194).
