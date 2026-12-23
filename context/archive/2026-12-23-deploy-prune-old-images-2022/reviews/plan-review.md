# Plan review: deploy-prune-old-images-2022

## Findings
- F1 (Warning) The marker changes the helper image's RUN line and so its cache key: a host keeps the existing tools
  image (same tag), so nothing rebuilds until it is missing; a rebuild costs one build. Decision: accept, name it in
  the CHANGELOG.
- F2 (Warning) `docker builder prune` with `~=` may be refused by an old daemon; a refused prune must not fail a
  release that is already live. Decision: as planned, a refusal is named in the step and the run goes on; the host-wide
  prune keeps its current failure behaviour.
- F3 (Suggestion) `cleanup --keep=<n>` no longer keeps tags of the kept folders: say so in the README's cleanup list
  and the CHANGELOG, so an operator does not expect `--keep=5` to keep five images.
- F4 (Suggestion) Summing human sizes: convert with awk (decimal units as docker prints them), round to whole bytes,
  and treat an unknown text as 0.

## Verdict
Approved with F1-F4.
