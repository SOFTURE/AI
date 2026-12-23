# Implementation review: deploy-prune-old-images-2022

## Findings
- F1 (Checked) Retention: `clean_up_images` keeps `$TAG` and `find_previous_tag` only; `kept_releases` no longer feeds
  the image list. Deploy (after `up --wait` and the post-up hooks), `maintain` and `cleanup` share it. Tests: five
  tags with `releases.keep` 5 leave two, a rollback redeploy and a redeploy of the live tag keep the previous one.
- F2 (Checked) Failed deploys: a failure at the pull or at the health check of the switch issues no `image rm` and no
  prune and prints no cleanup step (new `it.each`).
- F3 (Checked) Other apps: the existing tests keep asserting that another project's repositories and another app's
  helper images are never listed; the build-cache prune names only `softure-deploy-tools-acme-app$`. The anchor was
  checked against a real daemon in research (Docker 29.10): `app$` matches neither `app2` nor `app.x`.
- F4 (Checked) A refused filter does not fail a live release (test), the host-wide prune keeps its failure behaviour.
- F5 (Checked) bash 3.2: no associative arrays or GNU-only flags; `awk` uses POSIX `match`/`substr`/`printf`.
- F6 (Suggestion, not taken) A setting for the number of image tags: the issue fixes the rule at live + previous; a
  setting can follow when an app asks.

## Verdict
Approved.
