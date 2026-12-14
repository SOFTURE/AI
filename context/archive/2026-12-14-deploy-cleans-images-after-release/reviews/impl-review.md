# Implementation review: deploy-cleans-images-after-release

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Suggestion | `clean_up_images` relies on globals set by its caller (verb, commit, rollback_tag, kept_releases). | Accepted as is: documented on the function; both callers set them (cleanup/maintain through `clean_up`, the deploy at its settings step and right before the call). |
| 2 | Suggestion | A deploy now runs `docker builder prune` on a CI runner in the end-to-end job. | Accepted: only cache unused for 24 h, on a throwaway runner. |
| 3 | Suggestion | `tests/repo/deploy-workflows.test.ts` cannot run in this container (no `ssh-keygen`). | Not caused by this change; CI runs it. |

Plan drift: none beyond the patch (not minor) version, recorded under Decisions (auto).
