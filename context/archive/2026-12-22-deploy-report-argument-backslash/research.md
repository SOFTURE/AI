# Research: deploy-report-argument-backslash

## Findings
- deploy.sh report: each word after `report` must match `OPS_ARGUMENT` (`^--[a-z][a-z0-9-]*(=.*)?$`), then becomes
  `--set key=value`. The backslash check runs on `$work/report.sql` only.
- psql substitutes `:key` with the variable's text and lexes it again as input, so a value can contribute anything a
  file could; `:'key'` quotes it as a literal and is safe.
- CLI `runRemoteReport`: `ARGUMENT` (`^--[a-z][a-z0-9-]*(?:=\S*)?$`) accepts any non-blank value; the file is read and
  sent as is.
- Tests: `tests/server-files.test.ts` (report suite, issue #247) and `tests/remote-cli.test.ts` (report suite).

## Options
1. Refuse a backslash in any report argument value, on both sides (chosen): the same rule as the file, simple to state.
2. Allow only a safe character class in values: stricter, but would refuse values reports use today (dates, emails,
   `pro=yearly`) unless the class is wide; option 1 removes the meta-command path completely.
