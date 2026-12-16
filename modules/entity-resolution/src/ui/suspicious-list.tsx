import { type ClassNames, createSlotClassGetter } from "@softure-ai/ui";
import type { EntityResolutionMessages } from "../messages/index.js";

// The admin page's suspicious entities: a name and one line of what disagrees. Read-only; the operator marks a
// platform key or resplits from the app.

export type SuspiciousListSlot = "root" | "empty" | "item" | "title" | "details";

export interface SuspiciousRow {
  readonly id: string;
  readonly title: string;
  readonly details: string;
}

export interface SuspiciousListProps {
  readonly rows: readonly SuspiciousRow[];
  readonly messages: EntityResolutionMessages;
  readonly classNames?: ClassNames<SuspiciousListSlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<SuspiciousListSlot, string>> = {
  root: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-3 sft:p-0 sft:font-sans",
  empty: "sft:m-0 sft:font-sans sft:text-sm sft:text-muted",
  item: "sft:flex sft:flex-col sft:gap-1 sft:border-t sft:border-border sft:pt-3 sft:first-of-type:border-t-0 sft:first-of-type:pt-0",
  title: "sft:m-0 sft:text-sm sft:font-semibold sft:text-foreground",
  details: "sft:m-0 sft:text-xs sft:text-muted",
};

export function SuspiciousList({ rows, messages, classNames, unstyled }: SuspiciousListProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  if (rows.length === 0) return <p className={slot("empty")}>{messages.admin.suspicious.empty}</p>;
  return (
    <ul className={slot("root")} aria-label={messages.admin.suspicious.title}>
      {rows.map((row) => (
        <li key={row.id} className={slot("item")} data-entity-id={row.id}>
          <p className={slot("title")}>{row.title}</p>
          <p className={slot("details")}>{row.details}</p>
        </li>
      ))}
    </ul>
  );
}
