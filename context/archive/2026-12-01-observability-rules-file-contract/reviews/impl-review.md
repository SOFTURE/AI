# Implementation review: observability-rules-file-contract

Verdict: approve. `GRAFANA_RULES_PATH` and `toGrafanaFolderUid` live in one module and are exported from `/node`.
`grafana apply` keeps every existing option (`--rules` and `--rules=` still win) and reads the documented path when
none is given. `grafana check` makes no network call and reads no variable (the test asserts zero Grafana calls with
an empty environment); it names the expected path when the file is missing, the expected and actual UID with the app
name on a mismatch, and asks for `--app` when no name is known. Option parsing is shared by both subcommands, each
with its own allowed options, so `check --commit` is a usage error. README states both conventions and the check,
and its example folder UID now follows the convention; CHANGELOG `Unreleased` carries the migration. No findings.
