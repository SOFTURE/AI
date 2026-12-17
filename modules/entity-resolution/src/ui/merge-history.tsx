"use client";

import { Button, type ClassNames, createSlotClassGetter, FormError } from "@softure-ai/ui";
import { useActionState } from "react";
import { INITIAL_ADMIN_ACTION_STATE } from "../contract.js";
import { LOG_FIELD } from "../fields.js";
import { getEntityResolutionErrorMessage, type EntityResolutionMessages } from "../messages/index.js";
import type { AdminAction } from "./review-queue.js";

// The admin page's recent merges and attaches, newest first, each with an Undo button while it stands. The button
// submits the ledger row's id to the undo action, which checks the admin role first and refreshes the page.

export type MergeHistorySlot = "root" | "empty" | "item" | "title" | "details" | "status";

/** One ledger row, prepared on the server. */
export interface MergeHistoryRow {
  readonly id: string;
  /** What happened, e.g. "Ania Hair merged into Salon Ania". */
  readonly title: string;
  /** How, when and why, one line each. */
  readonly details: readonly string[];
  /** The accessible name of the Undo button; `null` when the row was undone already. */
  readonly undoLabel: string | null;
}

export interface MergeHistoryProps {
  readonly rows: readonly MergeHistoryRow[];
  readonly undoAction: AdminAction;
  readonly messages: EntityResolutionMessages;
  readonly classNames?: ClassNames<MergeHistorySlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<MergeHistorySlot, string>> = {
  root: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-3 sft:p-0 sft:font-sans",
  empty: "sft:m-0 sft:font-sans sft:text-sm sft:text-muted",
  item: "sft:flex sft:flex-col sft:gap-1 sft:border-t sft:border-border sft:pt-3 sft:first-of-type:border-t-0 sft:first-of-type:pt-0",
  title: "sft:m-0 sft:text-sm sft:font-semibold sft:text-foreground",
  details: "sft:m-0 sft:text-xs sft:text-muted",
  status: "sft:m-0 sft:text-xs sft:text-muted",
};

type Slot = (part: MergeHistorySlot) => string | undefined;

function MergeRow({ row, undoAction, messages, slot, unstyled }: { row: MergeHistoryRow; undoAction: AdminAction; messages: EntityResolutionMessages; slot: Slot; unstyled: boolean | undefined }) {
  const [state, undo, isUndoing] = useActionState(undoAction, INITIAL_ADMIN_ACTION_STATE);
  const copy = messages.admin.merges;
  return (
    <li className={slot("item")} data-log-id={row.id}>
      <p className={slot("title")}>{row.title}</p>
      {row.details.map((line) => (
        <p key={line} className={slot("details")}>
          {line}
        </p>
      ))}
      {row.undoLabel === null ? (
        <p className={slot("status")}>{copy.undone}</p>
      ) : (
        <form action={undo}>
          <input type="hidden" name={LOG_FIELD} value={row.id} />
          <Button type="submit" variant="ghost" size="sm" pending={isUndoing} disabled={isUndoing} aria-label={row.undoLabel} unstyled={unstyled}>
            {isUndoing ? copy.undoing : copy.undo}
          </Button>
        </form>
      )}
      <FormError message={state.status === "error" ? getEntityResolutionErrorMessage(state.error, messages) : undefined} unstyled={unstyled} />
    </li>
  );
}

export function MergeHistory({ rows, undoAction, messages, classNames, unstyled }: MergeHistoryProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  if (rows.length === 0) return <p className={slot("empty")}>{messages.admin.merges.empty}</p>;
  return (
    <ul className={slot("root")} aria-label={messages.admin.merges.title}>
      {rows.map((row) => (
        <MergeRow key={row.id} row={row} undoAction={undoAction} messages={messages} slot={slot} unstyled={unstyled} />
      ))}
    </ul>
  );
}
