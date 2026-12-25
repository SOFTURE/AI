# Plan review: backup-derived-tables

Verdict: approve.

- Meets the acceptance without a deploy.json edit: the database carries the marks, and every dump path (deploy.sh
  host and compose-exec, `softure-backup run`) and both verifications read them.
- Option 1 (generated list) would need regeneration; option 2 has no manifests at dump time. Option 3 is the only one
  that holds for the Cloudflare host path.
- The db package joins the issue's list because it is the only code with the manifests at deploy time; noted in D1.
- Risk check: adopt ignores comments; no module comments its tables today. The first deploy after upgrading still
  dumps derived rows (backup runs before migrate); acceptable, says so in the CHANGELOG.
- bash 3.2: the filtering of verify-tables must use plain loops and `case`, no associative arrays.
