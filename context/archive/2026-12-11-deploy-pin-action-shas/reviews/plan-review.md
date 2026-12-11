# Plan review: deploy-pin-action-shas

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A YAML parse would miss refs in `.tmpl` files with `{{…}}` placeholders. | Accepted: the check reads lines with a regex, no YAML parse. |
| 2 | Warning | Dependabot must keep updating SHA-pinned actions. | Accepted: it bumps SHA pins with a version comment; the comment format `# vX.Y.Z` is what it rewrites. |
| 3 | Suggestion | Also flag `docker://image:tag`. | Rejected for this change: no workflow uses it; noted in the README as out of scope. |
