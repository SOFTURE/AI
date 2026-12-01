# Implementation review: deploy-init-report-job

Verdict: approve. The VPS template now ends with the example's `report` job (`needs: [build, deploy]`, `if: always()
&& needs.build.result == 'success'`, `contents: write` on this job only), pinned to `{{workflowsRef}}`; a test parses
the generated caller and compares its `report` job with `examples/deploy.yml`'s, so the two cannot drift again, and
another checks every `with:` key against `deploy-report.yml`'s declared inputs. The top-level `permissions` stay
`contents: read`, so no other job gains write access. `init` warns only when it kept `deploy.yml` and the kept text
names no `deploy-report.yml`; a caller it cannot read (a dangling link) gets no warning rather than a crash. The
earlier test that kept every caller now keeps a deploy caller with a report job, which is what "no warning" means.
README's init row and CHANGELOG `Unreleased` (with the migration step) are updated. No Polish, no new dependency, no
export change; a patch release fits.
