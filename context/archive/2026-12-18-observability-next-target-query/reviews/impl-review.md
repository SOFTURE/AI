# Implementation review: observability-next-target-query

Verdict: approve.

- Matches the plan: the processor cuts `http.target` at its `?` and sets `url.query=REDACTED` on server spans in
  `onEnding`; `startObservability` installs it whenever traces are exported, copying stable names only with
  `traces.stableHttpAttributes`. D1 to D4 hold.
- The exact test from #1833 is in (`/x?name=secret` → `/x`, `url.path=/x`, `url.query=REDACTED`, no `secret`), and the
  OTLP-level tests assert no `secret` reaches the receiver with the option on, off, and in `startObservability`.
- `url.path` is computed from the target before it is cut, so a full-URL target still yields its path.
- Client spans and server spans without a query are untouched; Node.js apps' `node:http` spans carry no
  `http.target`, so the processor added there changes nothing for them.
