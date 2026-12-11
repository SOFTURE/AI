# Plan review: html-parser-css-what

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A hand-written Markdown serializer can differ from `node-html-markdown` on pages the tests do not cover (blog articles through the proxy). | Accepted: phase 3 adds tests for every construct a blog article uses (headings, lists, nested lists, code, quotes, tables, emphasis, images) and escaping. |
| 2 | Warning | `htmlparser2` is not a full HTML5 tree builder: implied end tags (`<p>` before a block, `<li>` siblings) differ from `node-html-parser`. | Accepted: `htmlparser2` closes `p`, `li`, `td`, `tr` implicitly; the existing readable-text tests cover lists and tables and must stay unchanged. |
| 3 | Suggestion | The guard test should cover every root override, not only `css-what`. | Applied: phase 1 checks every override leaf. |
| 4 | Suggestion | Check that `css-select@7`'s ESM-only build loads under the packages' `tsc` builds and Vitest. | Applied: build and tests are in Done when. |
