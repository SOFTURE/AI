# Implementation review: html-parser-css-what

Verdict: approve. The code follows the plan; the existing tests of both packages pass unchanged.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | `css-select`'s generic `selectAll` infers the element type from the root (`Document | Element`), so results were typed as documents. | Applied: `findAll`/`findOne` helpers pin `<AnyNode, Element>`. |
| 2 | Suggestion | The root `css-select -> css-what` override is dead once no package depends on `css-select` 5. | Applied: removed; the new repository test keeps any future override honest. |
| 3 | Suggestion | `**this** .` keeps the space an author left inside `<b>`; `node-html-markdown` did the same. | Accepted as is. |
