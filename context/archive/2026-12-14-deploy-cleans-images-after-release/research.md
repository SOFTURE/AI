# Research: deploy-cleans-images-after-release

## Question
Where can a release remove old image tags safely, and what does the existing cleanup already do?

## Findings
- `clean_up <keep>` (deploy.sh.tmpl) runs the steps `releases`, `images`, `tools-images`, `dangling`, `build-cache`.
  `images` keeps `$TAG`, the rollback tag (`TAG` of `.env.prod.prev`) and the tags of `kept_releases`, and never an
  image a container uses; only `$IMAGE`, `$WORKER_IMAGE` and `softure-deploy-tools` are listed.
- A deploy's `settings` step already runs `plan_releases "$release_keep"` with `rollback_tag=$previous_tag` and drops
  the folders beyond it, so `kept_releases` holds the newest `keep` folders (the new tag's folder included) when the
  release ends.
- After the `switch`, `.env.prod.prev` is the replaced `.env.prod`, so its `TAG` is `$previous_tag`: `clean_up`'s
  rollback tag equals the deploy's.
- The verify of the deploy workflow runs in a later job over HTTP; removing tags older than the rollback target cannot
  change its outcome, and a failed verify still finds the previous tag on the host for the rollback redeploy.
- Tests: `tests/server-files.test.ts` runs the generated script against a fake `docker` that logs every call
  (`DOCKER_IMAGES`, `USED_IMAGE_IDS`); the deploy tests that compare the whole step list need the new steps.

## Recommendation
Split `clean_up` into the release-folder step and `clean_up_images` (images to build-cache); the deploy calls
`clean_up_images` with `commit=yes` after the post-up hooks, before "is live", followed by a `disk-after` step.
