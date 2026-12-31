# Plan review: bump-softure-packages-2026-12-31

Verdict: approved. A patch bump of one transitive package to the lowest version that fixes two high advisories,
inside the ranges its dependents declare. Nothing in the project's code uses `ws` directly, so no adaptation and no
new test; the audit, the doctor and the gates cover the result.
