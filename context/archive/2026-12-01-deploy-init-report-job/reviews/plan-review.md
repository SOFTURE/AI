# Plan review: deploy-init-report-job

Verdict: approve. The plan copies the job the example and the README already document, so the generated caller and
the documented one stop disagreeing, and a test that compares the report job with the example's keeps them together.
Pinning to `{{workflowsRef}}` matches the other `uses:` lines and the Cloudflare template. The `if:` keeps the report on
a failed deploy, which is when the status matters most. The warning covers apps that already ran `init` without
touching their file, and matching on the workflow name avoids false alarms on pinned callers. Tests go red first on
the job list that pinned the bug. A patch fits.
