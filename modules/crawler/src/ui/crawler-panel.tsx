// The crawler admin panel: every source with its state, pause, queue depth, task counts and last block, and the newest
// stored pages. Rows come prepared from the server (`toCrawlerPanelData`): copy already applied, codes only, never page
// content. No actions: an operator pauses or resumes a source's queue on the jobs page. Styling only from
// @softure-ai/ui classes, overridable per slot.
import { type ClassNames, createSlotClassGetter } from "@softure-ai/ui";
import type { CrawlTaskStatus } from "../contract.js";
import type { CrawlerMessages } from "../messages/index.js";
import type { CrawlSourceState } from "../server/overview.js";

export type CrawlerPanelSlot = "root" | "section" | "sectionTitle" | "list" | "item" | "header" | "title" | "status" | "details" | "detail" | "empty";

export interface CrawlerPanelSource {
  readonly name: string;
  readonly state: CrawlSourceState;
  readonly stateLabel: string;
  /** Lines under the name, already in the app's copy. */
  readonly details: readonly string[];
}

export interface CrawlerPanelSnapshot {
  readonly taskId: string;
  /** `source · url`. */
  readonly heading: string;
  readonly status: CrawlTaskStatus;
  readonly statusLabel: string;
  readonly details: readonly string[];
}

export interface CrawlerPanelProps {
  readonly sources: readonly CrawlerPanelSource[];
  readonly snapshots: readonly CrawlerPanelSnapshot[];
  readonly messages: CrawlerMessages;
  readonly classNames?: ClassNames<CrawlerPanelSlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<CrawlerPanelSlot, string>> = {
  root: "sft:flex sft:flex-col sft:gap-4 sft:font-sans",
  section: "sft:flex sft:flex-col sft:gap-3",
  sectionTitle: "sft:m-0 sft:text-base sft:font-semibold sft:text-foreground",
  list: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-4 sft:p-0",
  item: "sft:flex sft:flex-col sft:gap-2",
  header: "sft:flex sft:flex-wrap sft:items-center sft:justify-between sft:gap-2",
  title: "sft:m-0 sft:text-sm sft:font-medium sft:text-foreground sft:break-all",
  status: "sft:text-xs sft:font-medium",
  details: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-1 sft:p-0",
  detail: "sft:m-0 sft:text-xs sft:text-muted",
  empty: "sft:m-0 sft:text-sm sft:text-muted",
};

export function CrawlerPanel({ sources, snapshots, messages, classNames, unstyled }: CrawlerPanelProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  const details = (lines: readonly string[]) =>
    lines.length === 0 ? null : (
      <ul className={slot("details")}>
        {lines.map((line) => (
          <li key={line} className={slot("detail")}>
            {line}
          </li>
        ))}
      </ul>
    );
  return (
    <div className={slot("root")}>
      <section className={slot("section")} aria-labelledby="sft-crawler-sources">
        <h2 id="sft-crawler-sources" className={slot("sectionTitle")}>
          {messages.sources.title}
        </h2>
        {sources.length === 0 ? (
          <p className={slot("empty")}>{messages.sources.empty}</p>
        ) : (
          <ul className={slot("list")}>
            {sources.map((source) => (
              <li key={source.name} className={slot("item")} data-state={source.state}>
                <div className={slot("header")}>
                  <h3 className={slot("title")}>{source.name}</h3>
                  <span className={slot("status")}>{source.stateLabel}</span>
                </div>
                {details(source.details)}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={slot("section")} aria-labelledby="sft-crawler-snapshots">
        <h2 id="sft-crawler-snapshots" className={slot("sectionTitle")}>
          {messages.snapshots.title}
        </h2>
        {snapshots.length === 0 ? (
          <p className={slot("empty")}>{messages.snapshots.empty}</p>
        ) : (
          <ul className={slot("list")}>
            {snapshots.map((snapshot) => (
              <li key={snapshot.taskId} className={slot("item")} data-status={snapshot.status}>
                <div className={slot("header")}>
                  <h3 className={slot("title")}>{snapshot.heading}</h3>
                  <span className={slot("status")}>{snapshot.statusLabel}</span>
                </div>
                {details(snapshot.details)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
