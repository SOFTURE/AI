"use client";

// One draft for its reviewer: what the AI saw, the current text to edit, a box to ask the AI for a change, approve
// (optionally at a time) and reject, and the history of versions. A decided draft shows its outcome instead of the
// forms. The view comes prepared from the server (`toDraftView` in `/next`), already in the app's copy; every form
// posts to a server action with the draft id and the version the reviewer saw, so a stale page gets a conflict.
import { ActionForm, type ActionResult, type ClassNames, createSlotClassGetter, TextField } from "@softure-ai/ui";
import { formatMessage, type ErrorCode } from "@softure-ai/core";
import { getDraftsErrorMessage, type DraftsMessages } from "../messages/index.js";
import { DateTimeField, TextAreaField } from "./fields.js";

export type DraftViewSlot = "root" | "section" | "heading" | "notes" | "note" | "context" | "contextLine" | "history" | "version" | "versionLine" | "versionBody" | "link";

/** A server action of the view: the form's data in, `ok()` or an error code out. */
export type DraftViewAction = (formData: FormData) => Promise<ActionResult>;

export interface DraftViewActions {
  readonly edit: DraftViewAction;
  readonly revise: DraftViewAction;
  readonly approve: DraftViewAction;
  readonly reject: DraftViewAction;
}

/** One version in the history, already in the app's copy. */
export interface DraftViewVersion {
  readonly version: number;
  /** "Version 2, rewritten by AI, 21 Oct 2026, 10:01, by user-2". */
  readonly line: string;
  /** "Asked: More formal, please."; null for versions nobody asked for. */
  readonly feedback: string | null;
  readonly title: string | null;
  readonly body: string;
}

/** The draft as the view renders it. */
export interface DraftViewModel {
  readonly id: string;
  readonly version: number;
  readonly heading: string;
  readonly statusLabel: string;
  readonly isPending: boolean;
  readonly title: string | null;
  readonly body: string;
  /** What the AI saw, one line per entry of the context. */
  readonly context: readonly { readonly label: string; readonly value: string }[];
  /** The outcome and timing lines (approved by, goes out at, sent, failed, reminder), already in the app's copy. */
  readonly notes: readonly string[];
  readonly versions: readonly DraftViewVersion[];
  /** The draft that replaced this one; null unless superseded. */
  readonly newerHref: string | null;
  readonly inboxHref: string;
  /** The time zone a "send at" time is read in, for its hint. */
  readonly timeZone: string;
}

export interface DraftViewProps {
  readonly draft: DraftViewModel;
  readonly actions: DraftViewActions;
  readonly messages: DraftsMessages;
  readonly classNames?: ClassNames<DraftViewSlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<DraftViewSlot, string>> = {
  root: "sft:flex sft:flex-col sft:gap-4 sft:font-sans",
  section: "sft:flex sft:flex-col sft:gap-3",
  heading: "sft:m-0 sft:text-sm sft:font-medium sft:text-foreground",
  notes: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-1 sft:p-0",
  note: "sft:m-0 sft:text-sm sft:text-muted",
  context: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-1 sft:p-0",
  contextLine: "sft:m-0 sft:text-xs sft:text-muted",
  history: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-4 sft:p-0",
  version: "sft:flex sft:flex-col sft:gap-1",
  versionLine: "sft:m-0 sft:text-xs sft:text-muted",
  versionBody: "sft:m-0 sft:text-sm sft:text-foreground",
  link: "sft:text-accent sft:underline",
};

function Hidden({ draft }: { readonly draft: DraftViewModel }) {
  return (
    <>
      <input type="hidden" name="draftId" value={draft.id} />
      <input type="hidden" name="expectedVersion" value={String(draft.version)} />
    </>
  );
}

export function DraftView({ draft, actions, messages, classNames, unstyled }: DraftViewProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  const getErrorMessage = (code: ErrorCode) => getDraftsErrorMessage(messages, code);
  // A new version or a decision re-renders the page with new props; the key starts every form from them.
  const formKey = `${draft.id}:${String(draft.version)}:${draft.statusLabel}`;
  return (
    <div className={slot("root")} key={formKey}>
      <p className={slot("note")}>
        <a href={draft.inboxHref} className={slot("link")}>
          {messages.draft.back}
        </a>
      </p>
      {draft.notes.length > 0 && (
        <ul className={slot("notes")}>
          {draft.notes.map((note) => (
            <li key={note} className={slot("note")}>
              {note}
            </li>
          ))}
          {draft.newerHref !== null && (
            <li className={slot("note")}>
              <a href={draft.newerHref} className={slot("link")}>
                {messages.draft.openNewer}
              </a>
            </li>
          )}
        </ul>
      )}
      {draft.isPending ? (
        <>
          <section className={slot("section")}>
            <ActionForm action={actions.edit} getErrorMessage={getErrorMessage} submitLabel={messages.draft.save} successMessage={messages.draft.saved} submitVariant="secondary" unstyled={unstyled}>
              <Hidden draft={draft} />
              <TextField name="title" label={messages.draft.titleLabel} defaultValue={draft.title ?? ""} maxLength={500} unstyled={unstyled} />
              <TextAreaField name="body" label={messages.draft.bodyLabel} defaultValue={draft.body} required maxLength={100_000} rows={12} unstyled={unstyled} />
            </ActionForm>
          </section>
          <section className={slot("section")}>
            <ActionForm
              action={actions.revise}
              getErrorMessage={getErrorMessage}
              submitLabel={messages.draft.revise}
              pendingLabel={messages.draft.revising}
              successMessage={messages.draft.revised}
              submitVariant="secondary"
              unstyled={unstyled}
            >
              <Hidden draft={draft} />
              <TextAreaField name="feedback" label={messages.draft.reviseLabel} hint={messages.draft.reviseHint} required maxLength={4000} rows={3} unstyled={unstyled} />
            </ActionForm>
          </section>
          <section className={slot("section")}>
            <ActionForm action={actions.approve} getErrorMessage={getErrorMessage} submitLabel={messages.draft.approve} successMessage={messages.draft.approved} unstyled={unstyled}>
              <Hidden draft={draft} />
              <DateTimeField name="sendAt" label={messages.draft.sendAtLabel} hint={formatMessage(messages.draft.sendAtHint, { timeZone: draft.timeZone })} unstyled={unstyled} />
            </ActionForm>
            <ActionForm action={actions.reject} getErrorMessage={getErrorMessage} submitLabel={messages.draft.reject} successMessage={messages.draft.rejected} submitVariant="danger" unstyled={unstyled}>
              <Hidden draft={draft} />
            </ActionForm>
          </section>
        </>
      ) : (
        <section className={slot("section")} aria-label={messages.draft.bodyLabel}>
          {draft.title !== null && <p className={slot("heading")}>{draft.title}</p>}
          <p className={[slot("versionBody"), unstyled === true ? undefined : "sft:whitespace-pre-wrap"].filter(Boolean).join(" ")}>{draft.body}</p>
        </section>
      )}
      {draft.context.length > 0 && (
        <section className={slot("section")} aria-label={messages.draft.context}>
          <p className={slot("heading")}>{messages.draft.context}</p>
          <ul className={slot("context")}>
            {draft.context.map((line) => (
              <li key={line.label} className={slot("contextLine")}>
                {line.label}: {line.value}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={slot("section")} aria-label={messages.draft.history}>
        <p className={slot("heading")}>{messages.draft.history}</p>
        <ol className={slot("history")}>
          {[...draft.versions].reverse().map((version) => (
            <li key={version.version} className={slot("version")}>
              <p className={slot("versionLine")}>{version.line}</p>
              {version.feedback !== null && <p className={slot("versionLine")}>{version.feedback}</p>}
              {version.title !== null && <p className={slot("heading")}>{version.title}</p>}
              <p className={[slot("versionBody"), unstyled === true ? undefined : "sft:whitespace-pre-wrap"].filter(Boolean).join(" ")}>{version.body}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
