// The inbox: a counter per kind (each a filter link) over the list of waiting drafts. Rows come prepared from the
// server (`toDraftsInboxView` in `/next`), already in the app's copy; styling only from @softure-ai/ui classes.
import { type ClassNames, createSlotClassGetter } from "@softure-ai/ui";
import type { DraftsMessages } from "../messages/index.js";

export type DraftsInboxSlot = "root" | "counters" | "counter" | "list" | "item" | "header" | "kind" | "title" | "excerpt" | "meta" | "open" | "empty";

/** One counter over the list: all drafts or one kind, with the link that filters the list to it. */
export interface DraftsInboxCounter {
  readonly key: string;
  /** Already in the app's copy, e.g. "Replies: 3". */
  readonly label: string;
  readonly href: string;
  readonly isCurrent: boolean;
}

/** One waiting draft as the list renders it. */
export interface DraftsInboxRow {
  readonly id: string;
  readonly href: string;
  readonly kindLabel: string;
  readonly title: string;
  /** The body's first characters. */
  readonly excerpt: string;
  /** When it was written, already in the app's copy and time zone. */
  readonly meta: string;
}

export interface DraftsInboxProps {
  readonly counters: readonly DraftsInboxCounter[];
  readonly rows: readonly DraftsInboxRow[];
  readonly messages: DraftsMessages;
  readonly classNames?: ClassNames<DraftsInboxSlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<DraftsInboxSlot, string>> = {
  root: "sft:flex sft:flex-col sft:gap-4 sft:font-sans",
  counters: "sft:m-0 sft:flex sft:list-none sft:flex-wrap sft:gap-2 sft:p-0",
  counter: "sft:text-sm sft:text-muted sft:underline",
  list: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-4 sft:p-0",
  item: "sft:flex sft:flex-col sft:gap-1",
  header: "sft:flex sft:flex-wrap sft:items-center sft:justify-between sft:gap-2",
  kind: "sft:text-xs sft:font-medium sft:text-muted",
  title: "sft:m-0 sft:text-sm sft:font-medium sft:text-foreground",
  excerpt: "sft:m-0 sft:text-sm sft:text-muted",
  meta: "sft:m-0 sft:text-xs sft:text-muted",
  open: "sft:text-accent sft:underline",
  empty: "sft:m-0 sft:text-sm sft:text-muted",
};

const CURRENT_COUNTER = "sft:font-medium sft:text-foreground";

export function DraftsInbox({ counters, rows, messages, classNames, unstyled }: DraftsInboxProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  return (
    <div className={slot("root")}>
      <nav aria-label={messages.inbox.countsLabel}>
        <ul className={slot("counters")}>
          {counters.map((counter) => (
            <li key={counter.key}>
              <a
                href={counter.href}
                aria-current={counter.isCurrent ? "page" : undefined}
                className={[slot("counter"), counter.isCurrent && unstyled !== true ? CURRENT_COUNTER : undefined].filter(Boolean).join(" ")}
              >
                {counter.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {rows.length === 0 ? (
        <p className={slot("empty")}>{messages.inbox.empty}</p>
      ) : (
        <ul className={slot("list")}>
          {rows.map((row) => (
            <li key={row.id} className={slot("item")}>
              <div className={slot("header")}>
                <p className={slot("title")}>{row.title}</p>
                <span className={slot("kind")}>{row.kindLabel}</span>
              </div>
              <p className={slot("excerpt")}>{row.excerpt}</p>
              <p className={slot("meta")}>
                {row.meta}{" "}
                <a href={row.href} className={slot("open")}>
                  {messages.inbox.open}
                </a>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
