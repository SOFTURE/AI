# Plan review: testing-isolated-server-1640

Verdict: approve. The plan follows the issue's API (`isolatedServer` worker option, settle on by default) and rests on
Playwright's own wiring: overriding the `baseURL` fixture moves pages and API requests together, so no app code
changes beyond the option. The risks that would bring flakes back are covered: a stale server on the port fails
instead of being health-checked, an early exit fails with its output, and the settle wait is bounded and names the
action. Tracking the request events (not `Response.finished()`) reuses 0.6.2's lesson. Exposing both pieces as plain
functions keeps apps with their own fixture stacks served. The red test reproduces the cancelled action
deterministically with a slow endpoint. A minor fits a new API.
