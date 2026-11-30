# Plan review: auth-guard-page-checks

Verdict: approve. The plan answers all three proposals of #1535: the docs (on the exported function, where an editor
shows them, and in the README), the test helper, and a recorded reason for not adding a validating guard mode (cost
per request, and it would still not protect pages outside `protect`). The helper errs toward listing a page, which is
the safe side for a check, and its options cover the cases the example app actually has (module pages mounted by
re-export). Route mapping follows Next's folder rules (groups, slots, private folders) and the guard's prefix rules,
so `protect` means the same in both. Running it over the example app proves it on a real tree. The tests cover the
empty, boundary (segment prefix) and failure cases. A patch fits: no runtime code changes.
