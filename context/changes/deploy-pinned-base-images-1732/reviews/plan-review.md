---
change_id: deploy-pinned-base-images-1732
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and master (95043b2).

- Acceptance of #1732: every image the generated files build or run from is an exact tag with a digest; one module
  holds them and one script refreshes them, so the review finding is fixed in one place and each release carries the
  refresh.
- The mirror override (`NODE_IMAGE`) still works; the Debian compose variant is kept, so no collation change reaches
  an existing volume.
- The pin shape test catches a hand edit that drops the digest; the exact-tag check in the script stops a pin whose tag
  and digest disagree.
- Risk: pins age between releases; the README tells apps to add Dependabot's `docker-compose` entry and the release
  flow names the refresh step.

Verdict: approved, no changes.
