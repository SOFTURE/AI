"use client";

import { Button, type ClassNames, createSlotClassGetter, FormError } from "@softure-ai/ui";
import { useActionState } from "react";
import { INITIAL_ADMIN_ACTION_STATE, type AdminActionState } from "../contract.js";
import { REVIEW_FIELD } from "../fields.js";
import { getEntityResolutionErrorMessage, type EntityResolutionMessages } from "../messages/index.js";

// The admin page's review queue: each open pair with both sides' details and a Same and a Different button. Rows come
// prepared from the server; each button submits the item's id to its server action, which checks the admin role
// first and refreshes the page, so a decided pair leaves the list.

export type AdminAction = (previous: AdminActionState, formData: FormData) => Promise<AdminActionState>;

export type ReviewQueueSlot = "root" | "empty" | "item" | "title" | "side" | "details" | "actions";

/** One side of a pair, prepared on the server. */
export interface ReviewSideRow {
  /** The names, e.g. "Salon Ania". */
  readonly title: string;
  /** Addresses, keys and sources, one line each. */
  readonly lines: readonly string[];
}

/** One open pair, prepared on the server. */
export interface ReviewQueueRow {
  readonly id: string;
  /** The score and why it waits, e.g. "Score 0.78 · no_judge". */
  readonly title: string;
  readonly left: ReviewSideRow;
  readonly right: ReviewSideRow;
  /** Accessible names of the buttons, naming both sides. */
  readonly acceptLabel: string;
  readonly rejectLabel: string;
}

export interface ReviewQueueProps {
  readonly rows: readonly ReviewQueueRow[];
  readonly acceptAction: AdminAction;
  readonly rejectAction: AdminAction;
  readonly messages: EntityResolutionMessages;
  readonly classNames?: ClassNames<ReviewQueueSlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<ReviewQueueSlot, string>> = {
  root: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-3 sft:p-0 sft:font-sans",
  empty: "sft:m-0 sft:font-sans sft:text-sm sft:text-muted",
  item: "sft:flex sft:flex-col sft:gap-1 sft:border-t sft:border-border sft:pt-3 sft:first-of-type:border-t-0 sft:first-of-type:pt-0",
  title: "sft:m-0 sft:text-sm sft:font-semibold sft:text-foreground",
  side: "sft:m-0 sft:text-sm sft:text-foreground",
  details: "sft:m-0 sft:text-xs sft:text-muted",
  actions: "sft:flex sft:items-center sft:gap-2",
};

type Slot = (part: ReviewQueueSlot) => string | undefined;

function Side({ side, slot }: { side: ReviewSideRow; slot: Slot }) {
  return (
    <div>
      <p className={slot("side")}>{side.title}</p>
      {side.lines.map((line) => (
        <p key={line} className={slot("details")}>
          {line}
        </p>
      ))}
    </div>
  );
}

function ReviewItemRow({ row, acceptAction, rejectAction, messages, slot, unstyled }: { row: ReviewQueueRow; acceptAction: AdminAction; rejectAction: AdminAction; messages: EntityResolutionMessages; slot: Slot; unstyled: boolean | undefined }) {
  const [accepted, accept, isAccepting] = useActionState(acceptAction, INITIAL_ADMIN_ACTION_STATE);
  const [rejected, reject, isRejecting] = useActionState(rejectAction, INITIAL_ADMIN_ACTION_STATE);
  const copy = messages.admin.review;
  const failed = accepted.status === "error" ? accepted : rejected.status === "error" ? rejected : null;
  const isPending = isAccepting || isRejecting;
  return (
    <li className={slot("item")} data-review-id={row.id}>
      <p className={slot("title")}>{row.title}</p>
      <Side side={row.left} slot={slot} />
      <Side side={row.right} slot={slot} />
      <div className={slot("actions")}>
        <form action={accept}>
          <input type="hidden" name={REVIEW_FIELD} value={row.id} />
          <Button type="submit" variant="primary" size="sm" pending={isAccepting} disabled={isPending} aria-label={row.acceptLabel} unstyled={unstyled}>
            {isAccepting ? copy.accepting : copy.accept}
          </Button>
        </form>
        <form action={reject}>
          <input type="hidden" name={REVIEW_FIELD} value={row.id} />
          <Button type="submit" variant="ghost" size="sm" pending={isRejecting} disabled={isPending} aria-label={row.rejectLabel} unstyled={unstyled}>
            {isRejecting ? copy.rejecting : copy.reject}
          </Button>
        </form>
      </div>
      <FormError message={failed === null ? undefined : getEntityResolutionErrorMessage(failed.error, messages)} unstyled={unstyled} />
    </li>
  );
}

export function ReviewQueue({ rows, acceptAction, rejectAction, messages, classNames, unstyled }: ReviewQueueProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  if (rows.length === 0) return <p className={slot("empty")}>{messages.admin.review.empty}</p>;
  return (
    <ul className={slot("root")} aria-label={messages.admin.review.title}>
      {rows.map((row) => (
        <ReviewItemRow key={row.id} row={row} acceptAction={acceptAction} rejectAction={rejectAction} messages={messages} slot={slot} unstyled={unstyled} />
      ))}
    </ul>
  );
}
