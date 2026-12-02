---
change_id: blog-refusing-hosts-1600
status: archived
---

# Plan: refusing hosts for the external link check (issue #1600)

Input: change.md, research.md. Complexity: small (one module, its tests, docs).

## Phase 1: the option and the rule (TDD)

Files: `modules/blog/src/quality/{external-links,check-files,options,catalog}.ts`, `modules/blog/tests/quality/links.test.ts`.

- Red tests first: a listed host (and a subdomain of it) answering 403 gives `external-link-refused` (warning); the
  same host answering 404 stays `external-link-dead`; an unlisted host answering 403 stays `external-link-dead`;
  `checkArticleFiles` applies a `severity` override to an external finding.
- `quality.externalLinks.refusingHosts`: lowercase hostnames, default `[]`.
- `checkExternalLinks(links, fetch, { refusingHosts })` keeps its two-argument call.

## Phase 2: docs

`modules/blog/README.md` (rule table and the `--external` paragraph), `modules/blog/CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- 401, 403 and 429 count as a refusal; everything else from the host stays an error.
- A listed host covers its subdomains (`nbp.pl` covers `www.nbp.pl`).
- Release as a patch (0.5.5): a new optional option and a new warning rule.

## Progress

- [x] Phase 1: option and rule
- [x] Phase 2: README and CHANGELOG
- [x] Implementation review: approved
