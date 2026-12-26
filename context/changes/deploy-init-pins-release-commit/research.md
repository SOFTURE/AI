# Research: deploy-init-pins-release-commit

## Findings
- `tools/deploy/src/init/generate.ts`: `DEFAULT_WORKFLOWS_REF = "master"`; `workflowsPinned` is true only with the flag.
  The templates render `{{workflowsRef}}` in every `uses:` of SOFTURE/AI and a header comment per state.
- `tools/deploy/src/init/answers.ts`: `workflowsRef` must be a 40-hex SHA.
- `tools/deploy/src/cli/init-command.ts`: reads the CLI version from `../../package.json` relative to the module
  (works from `src/cli/` and from the bundled `dist/cli/main.js`); warns when callers call master.
- `.github/workflows/release.yml` builds every package (`npm run build`) on the tagged commit: the tag is checked out,
  `github.ref_type` is `tag` and `github.ref_name` the tag (`deploy@x.y.z`) both for a pushed tag and for the
  `workflow_dispatch` that `auto-release.yml` starts with the tag as ref. `git rev-parse HEAD` there is the tag's commit.
- npm does not write `gitHead` into the packed `package.json`, so the commit has to be written by the build.
- The release tag's commit carries workflows whose `deploy-cli-version` defaults equal the package version: the pin
  the README already recommends ("Which ref callers pin").

## Options
- A. Stamp at build time: the deploy package's `build` writes `dist/release-commit.json` (`tag`, `commit`) when it runs
  in the release of its own tag; init reads it and uses it as the default ref. No network, immutable, offline.
- B. Resolve the tag at init time with `git ls-remote`: needs git and network, fails offline. Rejected.
- C. Refuse init without `--workflows-ref`: breaks every existing script and the init e2e image. Rejected.

## Recommendation
Option A, with a fallback to `master` and the existing warning for builds that carry no stamp.
