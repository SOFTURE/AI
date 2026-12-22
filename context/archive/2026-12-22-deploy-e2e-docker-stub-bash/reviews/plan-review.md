# Plan review: deploy-e2e-docker-stub-bash

Verdict: approve. The cause is shown (bash applies `${*##pat}` per parameter), the red reproduces it locally, and the
fix is confined to the test stub; the macOS workflow on master proves it with the system tools.
