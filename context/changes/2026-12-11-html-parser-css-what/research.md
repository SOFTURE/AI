# Research: html-parser-css-what

## Findings

- `node-html-parser` 9.0.17 depends on `css-select@^5.1.0` -> `css-what@^6.1.0`; no release moves to `css-select@7`.
- `node-html-markdown` 2.0.0 (latest) depends on `node-html-parser@^6.1.13`, the same chain.
- `css-select@7.0.0` takes `css-what@^8.0.0`, `domhandler@^6`, `domutils@^4`, `nth-check@^3`, `boolbase@^2`; ESM only,
  Node >= 20.19. `htmlparser2@12` takes `domhandler@^6`, `domutils@^4`, `entities@^8`, `domelementtype@^3`: the same
  family (one maintainer), so parser and selector engine share one tree type. The whole closure is 10 packages.
- Alternatives weighed:
  - unified (`hast-util-from-html`, `hast-util-select`, `hast-util-to-mdast`, `mdast-util-to-markdown`): no
    `css-what`, but about 90 packages for a robots/sitemap package.
  - `turndown`: parses with `@mixmark-io/domino`, no tables without an unmaintained plugin, different output.
  - Keeping `node-html-parser` and documenting an app-side override: the issue asks for the packages to resolve the
    fix themselves.
- Both packages are `"type": "module"` with `engines.node >= 22`: ESM-only dependencies fit.
- Selectors in use: tag lists, `[attr]`, `[attr="v"]`, `a.back`, `.toc`, `#content`, `header, footer`; all supported
  by `css-select`.
- The repository's lockfile records each package's declared ranges even where `overrides` change the resolution
  (`node_modules/css-select` declares `css-what: ^6.1.0` while 8.1.0 is installed), so a repository test can tell when
  a published package depends on an override to be safe.

## Recommendation

Swap `node-html-parser` for `htmlparser2` + `css-select@7` in both packages, and replace `node-html-markdown` with a
small Markdown serializer over the `domhandler` tree in `seo`. Guard it with a repository test that fails when any
published package's production closure declares a range that a root `overrides` entry exists to replace.
