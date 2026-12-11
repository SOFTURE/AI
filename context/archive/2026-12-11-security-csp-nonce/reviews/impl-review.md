# Implementation review: security-csp-nonce

Verdict: approve. The code follows the plan; one drift, recorded below.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | The report body was first narrowed by hand; the convention is a zod schema at the boundary. | Applied: both formats are zod schemas (`looseObject`, fields as optional values cut to 512 characters). |
| 2 | Warning | `x-middleware-override-headers` order differs from `NextResponse.next` (incoming headers first, then ours). | Accepted: Next treats it as a set; the test compares it as one and every other field exactly. |
| 3 | Suggestion | `apply` rebuilds the response; a `NextResponse`'s cookie API is gone on the copy. | Accepted: cookies already set are `set-cookie` / `x-middleware-set-cookie` headers and are copied (tested); `apply` is documented to go last. |
| 4 | Suggestion | `replace` was not in the plan's option list. | Accepted: needed to narrow a default directive (an app with images from one CDN only); documented. |
