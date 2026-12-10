# Research: security-css-what-8-1-0

## Findings
- The root `package-lock.json` holds one `node_modules/css-what` entry, 6.2.2, required only by
  `node_modules/css-select` 5.2.2 as `^6.1.0`. The advisories cover `>= 3.0.0, < 8.1.0`; no 6.x or 7.x release is
  fixed, so a lockfile refresh inside `^6.1.0` cannot close the alerts.
- `css-select` 5.2.2 is reached through `node-html-parser` (9.0.15 in `@softure-ai/security` and `@softure-ai/seo`,
  6.1.13 through `node-html-markdown` 2.0.0 in `@softure-ai/seo`). The latest `node-html-parser` (9.0.17) still asks
  for `css-select ^5.1.0`; `css-select` 7.0.0 moves to `css-what ^8.0.0` but no parser release takes it. An override
  scoped to `css-select` is the only way to move `css-what`.
- `css-what` 8.1.0 is ESM only (`"type": "module"`, engines `node >= 20.19.0`). `css-select` 5.2.2's CommonJS build
  `require`s it, which works through Node's `require(esm)` (on by default since 20.19 and 22.12); the repository runs
  Node 22. Its ESM build imports it directly.
- `css-select` 5.2.2 uses four names from `css-what`: `parse`, `isTraversal`, `SelectorType`, `AttributeAction`; 8.1.0
  still exports all four. A scratch install of `node-html-parser` 9.0.15 with the override answers id, class,
  attribute (`=`, `^=`, `*=` with `i`), child, descendant, `:nth-child`, `:not` and selector lists the same as 6.2.2.
- In-repo consumers: `modules/security/src/readable-text.ts` and `modules/seo/src/server/html-to-markdown.ts`
  (`querySelector` / `querySelectorAll` with tag, attribute and list selectors), both covered by their package tests.
- Root `overrides` only shape this repository's install; adopting apps resolve their own trees, and no published
  package's `dependencies` or `peerDependencies` changes.
