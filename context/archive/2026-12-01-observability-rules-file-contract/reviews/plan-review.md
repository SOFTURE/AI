# Plan review: observability-rules-file-contract

Verdict: approve. Owning the location in the package that owns the file format is the simplest contract; the check
is offline, so an app can run it in CI without Grafana credentials, and the default `--rules` makes the documented
path the path of least effort. Deriving the folder UID from the package name with an `--app` override covers a
monorepo app. Skipping the optional `state.json` block is right: it lives in another repository. Tests cover the
missing file, a wrong UID and the name sources. Patch release fits an additive change on a 0.x package.
