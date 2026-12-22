# Implementation review: marketing-kit-guarded-clip-download

Verdict: approve. The diff matches the plan. Every hop, the first included, is checked before the transport sees it,
and the transport gets `redirect: "manual"`; a refused hop, a redirect past the limit and a file over the cap end as
`input` failures and leave no `.part` file. The time limit and the caller's signal share one controller: a time-out is
a `process` failure, the caller's abort still rejects with its own reason. A declared length over the cap cancels the
body unread; a streamed one stops at the first chunk past it. The id check runs before any folder is made. New
options are optional, no new dependency, the address rule names the module it mirrors.
