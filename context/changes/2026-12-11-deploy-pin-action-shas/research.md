# Research: deploy-pin-action-shas

## Findings

- `git ls-files` over `*.yml`, `*.yaml`, `*.tmpl`: 29 files hold third-party `uses:` lines, none pinned to a SHA:
  19 under `.github/` (workflows and composite actions), 6 deploy templates (`tools/deploy/templates/**`), and the
  examples `modules/backup/examples/backup-verify.yml`.
- Nine distinct refs. `git ls-remote --tags` (2026-12-11), the major tag and the newest release of that major point
  to the same commit in every case:

  | Ref | Release | Commit |
  | --- | --- | --- |
  | actions/cache@v6 | v6.1.0 | 55cc8345863c7cc4c66a329aec7e433d2d1c52a9 |
  | actions/checkout@v7 | v7.0.1 | 3d3c42e5aac5ba805825da76410c181273ba90b1 |
  | actions/download-artifact@v8 | v8.0.2 | 9000827ccba6bdab643e8b6fd33ac0654aef8333 |
  | actions/setup-node@v6 | v6.5.0 | 249970729cb0ef3589644e2896645e5dc5ba9c38 |
  | actions/setup-node@v7 | v7.2.0 | 8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce |
  | actions/upload-artifact@v7 | v7.0.2 | cf430e030ddbb5b0abf93d22962f4752f3646cd9 |
  | docker/build-push-action@v7 | v7.4.0 | c3c9e263c25d99ce0380d002d59b67737d91b0dc |
  | docker/login-action@v4 | v4.8.0 | 8aa5831fb8d48d8f76594c7ddde61ae58019f550 |
  | docker/setup-buildx-action@v4 | v4.4.1 | f87e5991a6d7451dcb8d9637bfbc97413f497069 |

- Repository tests match actions by prefix (`startsWith("actions/checkout@")`), except a few exact lists in
  `tests/repo/deploy-workflows.test.ts` and `tests/repo/deploy-cloudflare-action.test.ts` that name `@v7`/`@v8`/`@v6`.
- `@softure-ai/deploy/testing` already exports one guard for apps (`checkSharedHostCompose`); a second pure check
  fits there.
