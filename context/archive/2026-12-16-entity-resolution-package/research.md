# Research: entity-resolution-package

## Findings
- `modules/metering` is the closest shape: a Postgres schema, a zod options schema, `server/` functions on
  `ModuleContext<Queryable>`, a health probe, PGlite tests through `createTestDatabase(config.modules)`.
- `modules/billing` holds the admin page pattern: a server component behind `requireRole(adminRole)` from
  `@softure-ai/auth/next`, client lists from `../ui` driven by `useActionState`, top-level `"use server"` actions
  that authorize from the session (`authorizeRole`) before reading the form, then `revalidatePath`.
- `@softure-ai/llm` exposes `Llm.generateStructured({ system, prompt, schema })` returning `Result<..., LlmErrorCode>`;
  `@softure-ai/llm/testing` has `fakeModel(...responses)` for scripted answers.
- `@softure-ai/core` has `foldText` / `foldWords` (lower case, accents and Polish letters folded), usable for names
  and addresses on every runtime.
- No phone library is in the tree; E.164 for the cases the issue names (Polish numbers with and without the country
  code, `00` prefix, international numbers with a trunk `(0)`) needs only digit rules and a default calling code.

## Options
1. Match inside one database transaction, judge included: holds a lock during a model call (seconds).
2. Rules and hard keys in a transaction under one advisory lock; the judge called between transactions, its verdict
   applied in a second short transaction (chosen).
3. A queue of match jobs through `@softure-ai/jobs`: more moving parts than the issue needs; an app can still run
   `ingestObservations` from its own job.
