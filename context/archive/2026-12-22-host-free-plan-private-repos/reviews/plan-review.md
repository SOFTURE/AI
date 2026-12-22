# Plan review: host-free-plan-private-repos

Verdict: approve. The plan check runs only when `production` does not exist, so every repository that already has it
keeps today's calls and order. `--check` stays read-only: the check uses `GET` calls only. Refusing only on the plan
name `free` avoids stopping a paid account whose plan the operator cannot see. The repository-secrets mode drops the
tag policy, and the README says so, as the issue asks. No new dependency; no other package changes.
