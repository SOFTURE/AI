# Implementation review: guarded-form-actions

Verdict: approve.
- `useGuardedActionState` passes the raw action on the server (form post kept, proved by the server-render test) and
  the guarded wrapper in the browser; a synchronous throw is caught too. The cause goes to `console.error`.
- Every call site of the issue now uses it; no package source calls React's `useActionState` outside ui (guard test).
- Rejected states use `core.unexpected` (jobs and mailing show their generic copy for it), keep email, invoice
  details, plan, last day, token name, scopes and username, and never read a password or key.
- Each form has a rejection test; the existing suites of the ten packages pass unchanged.
- Ranges: ui 0.3.14 with the new export, the nine modules on `^0.3.14`; module notes under `## Unreleased`.
