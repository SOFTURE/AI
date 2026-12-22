# Implementation review: deploy-e2e-docker-stub-bash

Verdict: approve. The stub now takes the last `publish=` argument the same way under dash and bash; no other stub
expands `$*` with a pattern. The script under test is unchanged.
