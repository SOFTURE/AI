# @softure-ai/drafts

## 1. What it provides

An approval inbox for AI-written messages: the app's AI drafts a reply, a follow-up or a post, a person reads it,
edits it or asks the AI for a change, and only an approved draft goes out, through the app's own channel.

- **Drafts** per kind (`reply`, `follow-up`, app-defined) and subject (the app's entity id, e.g. a mail thread), with
  the context the AI saw, a title and a body, and a status: `pending`, `approved`, `rejected`, `superseded`, `sent`,
  `failed`.
- **Versions**: the first AI answer (`generated`), the app's own text stored with `addDraft` (`added`), an AI answer
  to a reviewer's feedback (`revised`) and a person's own change (`edited`), each with who asked, the feedback and the
  model.
- **Supersede**: a new draft for the same subject and kind replaces the pending one, so the inbox never shows two
  answers to one thread (a partial unique index holds it in the database).
- **Approve -> send**: approving enqueues the `drafts.send` job (at once or at a chosen time); the job calls the app's
  `onApproved`, whose answer marks the draft `sent` (with the app's id of what went out) or `failed` (with its code).
- **Reminders** on a working-day calendar per time zone: "remind me in 3 working days" skips the weekend and holidays
  and keeps the local time across DST changes; the `drafts.remind` schedule hands due reminders to `onReminderDue`.
- **Deletion**: `deleteDrafts` for a subject's drafts, and a GDPR user deletion that clears the user's ids (§11).
- **UI**: the inbox with a counter per kind, the draft view (context, edit, ask for a change, approve with an optional
  send time, reject, history), and `useDraftCounts` for a nav badge.

## 2. Installation

```bash
npm install @softure-ai/drafts @softure-ai/jobs @softure-ai/llm ai zod
```

`@softure-ai/llm` (with the AI SDK `ai` and a provider) is the app's model client; `@softure-ai/ui`, `react` and
`next` are optional peers for the pages and components.

## 3. Configuration

```ts
// softure.config.ts
import { drafts, retrySend } from "@softure-ai/drafts";
import { draftsJobQueues, draftsJobSchedules } from "@softure-ai/drafts/jobs";
import { jobs } from "@softure-ai/jobs";
import { authorizeRole, requireRole } from "@softure-ai/auth/next";
import { err, ok } from "@softure-ai/core";
import { z } from "zod";
import { llm } from "@/lib/llm"; // createLlm(...) of @softure-ai/llm

export default defineSoftureConfig({
  // ...
  modules: [
    jobs({ queues: { ...draftsJobQueues }, schedules: { ...draftsJobSchedules } }),
    drafts({
      llm,
      kinds: {
        reply: {
          buildPrompt: ({ context }) => ({ system: "You answer customer mail politely.", prompt: `Answer:\n${String(context.message)}` }),
        },
        outreach: {
          buildPrompt: ({ context }) => ({ prompt: `Write a first message to ${String(context.company)}.` }),
          output: {
            schema: z.object({ subject: z.string(), text: z.string() }),
            toDraft: (output: { subject: string; text: string }) => ({ title: output.subject, body: output.text }),
          },
        },
      },
      onApproved: async (draft, ctx) => {
        const sent = await sendMail(ctx, draft); // the app's channel
        if (sent.ok) return ok({ externalId: sent.value.messageId });
        return sent.error === "mail.unavailable" ? retrySend(sent.error) : err(sent.error);
      },
      onReminderDue: async (draft, ctx) => notifyOwner(ctx, draft),
      workingDays: { timeZone: "Europe/Warsaw", holidays: ["2026-11-11", "2026-12-24"] },
      panelRole: "admin",
      panelGuard: { requireRole, authorizeRole },
    }),
  ],
});
```

| Option | Default | Meaning |
| --- | --- | --- |
| `llm` | required | the app's `createLlm(...)` client (`generateText`, `generateStructured`) |
| `kinds` | required | kind name (`^[a-z][a-z0-9_-]{0,39}$`) -> `{ buildPrompt, buildRevisionPrompt?, output?, maxOutputTokens?, tools?, maxSteps? }` |
| `onApproved` | required | `(draft, ctx) => Promise<ok({ externalId? }) \| err(code) \| retrySend(code)>` |
| `onReminderDue` | none | `(draft, ctx) => Promise<void>`; without it due reminders are only cleared |
| `workingDays` | Sat and Sun off, app time zone | `{ timeZone?, weekend?: number[] (0 = Sunday), holidays?: "YYYY-MM-DD"[] }` |
| `panelRole` | `admin` | the role that may open the inbox, act on drafts and read the counts |
| `panelGuard` | none | `{ requireRole, authorizeRole }` from `@softure-ai/auth/next`; without it the pages are not found and the actions and counts refuse |

A kind's `buildPrompt({ kind, subjectId, context })` returns `{ system?, prompt }`. Without `output` the model answers
plain text, the draft's body; with `output` it fills the schema and `toDraft` gives `{ title?, body }`.
`buildRevisionPrompt({ ..., original, title, body, feedback })` writes the revision prompt; the default repeats the
first prompt, then the current draft and the request (`buildDefaultRevisionPrompt` of `/server`).
A kind's `tools` (an AI SDK `ToolSet`, or a builder `({ kind, subjectId, context }) => ToolSet` so the tools can depend
on the subject) and `maxSteps` go to the model for the first version and for every revision: with `maxSteps` above 1
the model may call the tools (fetch the recipient's website, search the web) and read their results before it writes.
A kind without tools sends none (`@softure-ai/llm` `^0.4.2`).

### Server functions (`@softure-ai/drafts/server`)

Every function takes `{ db, clock, config }`; `db` may be the caller's transaction.

| Function | What it does |
| --- | --- |
| `createDraft(ctx, { kind, subjectId, context, actorId? })` | asks the model and stores a pending draft, superseding the pending one; `llm.*` or `drafts.invalid_output` write nothing |
| `addDraft(ctx, { kind, subjectId, context, title?, body, actorId? })` | stores a draft the app wrote itself, superseding the same way |
| `requestRevision(ctx, id, { feedback, actorId, expectedVersion?, contextPatch? })` | the model's next version from the current text and the feedback |
| `editDraft(ctx, id, { title?, body, actorId, expectedVersion?, contextPatch? })` | a person's change as the next version; an unchanged text stores no version |
| `updateDraftContext(ctx, id, { patch, expectedVersion? })` | patches a pending draft's context without a new version, e.g. a change the owner asked for that a job runs later |
| `approveDraft(ctx, id, { actorId, sendAt?, expectedVersion? })` | `approved` and the `drafts.send` job in one transaction, due at `sendAt` |
| `rejectDraft(ctx, id, { actorId, expectedVersion? })` | `rejected`; it stays in the history |
| `getDraft`, `listDrafts({ status?, kind?, subjectId?, limit? })`, `countPendingDrafts` | reads; `listDrafts` lists pending ones by default, newest first |
| `deleteDrafts(ctx, { subjectId, kind? })` | deletes the subject's drafts in every status with their versions (§11) |
| `setDraftReminder(ctx, id, { at } \| { workingDays })`, `clearDraftReminder` | one reminder per draft, any status |

Writes answer `drafts.not_pending` for a decided or superseded draft and `drafts.conflict` when `expectedVersion` is
not the current one (another reviewer or a revision got there first).

A draft's `context` describes its current version. `contextPatch` on `requestRevision` and `editDraft` is merged in
the same transaction as the new version (the revision's prompt builders get the merged context), and
`updateDraftContext` merges a patch on its own. A patch's keys replace the context's keys, a key set to `null` is
removed, and the merged context stays within `MAX_CONTEXT_LENGTH` (else `drafts.invalid_input`). `addWorkingDays(from, days, calendar)` and
`isWorkingDay` (main entry) are the calendar on its own.

## 4. Mounting

```ts
// app/drafts/page.tsx
export { DraftsPage as default } from "@softure-ai/drafts/next";
// app/drafts/[id]/page.tsx
export { DraftPage as default } from "@softure-ai/drafts/next";
// app/api/softure/drafts/counts/route.ts
export { draftCountsRoute as GET } from "@softure-ai/drafts/next";
```

The worker runs the jobs: `handlers: { ...appHandlers, ...draftsJobHandlers }` from `@softure-ai/drafts/jobs`. An app
with its own page shell composes `listDrafts`, `countPendingDrafts`, `getDraft`, `toDraftsInboxCounters`,
`toDraftsInboxRows`, `toDraftView`, `DraftsInbox`, `DraftView` and the four actions (`editDraftAction`,
`reviseDraftAction`, `approveDraftAction`, `rejectDraftAction`). Routes move with `drafts({ routes: { inbox, counts } })`.

A nav badge:

```tsx
"use client";
import { useDraftCounts } from "@softure-ai/drafts/ui";

export function DraftsBadge() {
  const { counts } = useDraftCounts({ url: "/api/softure/drafts/counts" });
  return counts === null || counts.total === 0 ? null : <span>{counts.total}</span>;
}
```

## 5. Migrations and tables

Schema `drafts`, `migrations/0001_create_drafts.sql` and `0002_add_added_version_source.sql` (the `added` source):

- `drafts.drafts`: one row per draft with its newest title and body, status, version, `send_at`, `remind_at`,
  `error_code`, `external_id`, who decided and when, `superseded_by`; one pending row per `(kind, subject_id)`.
- `drafts.versions`: every version, `(draft_id, version)` primary key, deleted with its draft.

## 6. Environment variables

None.

## 7. Switches

None.

## 8. Appearance

`DraftsInbox` slots: `root`, `counters`, `counter`, `list`, `item`, `header`, `kind`, `title`, `excerpt`, `meta`, `open`,
`empty`. `DraftView` slots: `root`, `section`, `heading`, `notes`, `note`, `context`, `contextLine`, `history`,
`version`, `versionLine`, `versionBody`, `link`. Both take `unstyled`. Classes are `@softure-ai/ui`'s compiled `sft:`
classes on the `--sft-*` tokens; the forms are ui's `ActionForm` and fields.

## 9. Copy

`src/messages/en.ts`: `kinds` (labels per kind name, empty by default: an unnamed kind shows its name), `status`,
`source`, `inbox.*`, `draft.*`, `errors` (per error code, `unknown` for the rest). Name your kinds:
`drafts({ messages: { en: { kinds: { reply: "Replies", "follow-up": "Follow-ups" } } } })`.

## 10. Hooks

`onApproved` (sends an approved draft; required), `onReminderDue` (a due reminder), `panelGuard` (the role check of the
pages, actions and counts route). The send hook runs in a job, outside any transaction; a throw retries like
`retrySend`, and the last attempt marks the draft `failed` with `drafts.send_failed`. Only the kind and the error's
class are logged, never a draft's text.

## 11. GDPR

The module does not know who a draft is about: the subject id and the context are the app's. An app whose drafts hold
a person's data deletes them with its own subject: `deleteDrafts(ctx, { subjectId })` (or `{ subjectId, kind }`)
removes every draft of the subject in every status with all its versions, and a queued send of a deleted draft is
skipped. Or keep personal data out of `context` and pass ids.

The user ids the module stores itself (who asked for a version, `versions.actor_id`, and who approved or rejected a
draft, `drafts.decided_by`) are cleared when `@softure-ai/privacy` deletes that user (`privacy.deletes`); the drafts
stay, since they are about the app's subject. Without the privacy module, call `clearUserFromDrafts(ctx, userId)`.
The module has no export: it holds no data about a user beyond those ids.

## 12. Limitations

- One reminder per draft; a sequence of follow-ups is the app's own (a new draft of kind `follow-up` per step).
- No streaming: a draft is written in one model call, bounded by the client's `timeoutMs`.
- A `failed` draft stays failed; the app adds a new draft to try again.
- The inbox lists up to 200 waiting drafts per view; older ones stay reachable through `listDrafts`.

## Build

`npm run build -w modules/drafts` runs `tsc -p tsconfig.build.json`. Releasing:
[scripts/release/README.md](../../scripts/release/README.md).
