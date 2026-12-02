---
change_id: blog-refusing-hosts-1600
---

# Research

- `checkExternalUrl` sends HEAD, then GET on 400/403/404/405/501, with the user agent `softure-blog-link-check/1.0`;
  any non-2xx becomes `external-link-dead` (error) in `checkExternalLinks`.
- `checkArticleFiles` appends those findings without `getEffectiveSeverity`, so `quality.severity` cannot touch them.
- A WAF that blocks the runner's network cannot be fixed by another user agent from the package's side, and a
  browser-like agent would be impersonation; naming the host is the honest fix.
- `listQualityRules` (catalog) feeds the generated skill reference, so a new rule needs a catalog entry.
