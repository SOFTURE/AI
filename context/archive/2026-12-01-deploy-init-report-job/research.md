# Research: deploy-init-report-job

## Findings
- `tools/deploy/templates/.github/workflows/deploy.yml.tmpl` (VPS) renders jobs `build` (calls `deploy-app.yml` with
  `deploy: false`) and `deploy` (the deploy action in `environment: production`). No `report` job.
- `tools/deploy/examples/deploy.yml` has `report: needs: [build, deploy]`, `if: ${{ always() && needs.build.result ==
  'success' }}`, `permissions: contents: write`, `uses: SOFTURE/AI/.github/workflows/deploy-report.yml@master`,
  `with: tag: ${{ github.event.release.tag_name || inputs.tag }}`. Its header comment on the top-level `permissions`
  says "`deploy` and `report` set their own".
- The Cloudflare template already has a `report` job (`needs: deploy`, `if: always()`), pinned to `{{workflowsRef}}`.
- `deploy-report.yml` (`workflow_call`) takes `tag` (required), `locale`, `deploy-cli-version`, `node-version`, `e2e`;
  its job asks for `contents: write`, which a called workflow only gets when the calling job grants it.
- `src/init/generate.test.ts` "the generated deploy caller" asserts `Object.keys(caller.jobs)` equals
  `["build", "deploy"]`, so the omission was pinned by a test; it also pins `--workflows-ref` on the build and deploy
  `uses:` lines.
- `writeInitFiles` keeps an existing file unless `--force` and returns it in `skipped`; `src/cli/init-command.ts`
  prints `kept <path>` and builds warnings from `listWorkflowsRefWarnings` and others. Nothing reads a kept caller's
  content today.
- README's init table row for `.github/workflows/deploy.yml` names `build` and `deploy` only.

## Risks
- A warning on a kept caller must not fire for a caller that does call the report (including a pinned one), so match
  on `deploy-report.yml` in the text, not on the exact `uses:` line.
