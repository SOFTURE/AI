// The deliverability section of the admin page: one item per stored check (DNS, blocklists, rates, DMARC), the worst
// first, with its status, value and times. `getDeliverabilityHealth` reads and formats the rows; the admin page of the
// module mounts the section, and an app with its own admin shell can mount it too.
import { formatMessage, type SoftureConfig } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { type ClassNames, createSlotClassGetter } from "@softure-ai/ui";
import { listDeliverabilityChecks, type DeliverabilityCheck } from "../deliverability/checks.js";
import type { MailingMessages } from "../messages/index.js";
import type { CheckStatus } from "../schema.js";

export type DeliverabilityHealthSlot = "root" | "title" | "lead" | "list" | "item" | "header" | "heading" | "status" | "details" | "detail" | "empty";

/** One check as the section renders it, in the app's copy. */
export interface DeliverabilityHealthRow {
  readonly checkId: string;
  readonly heading: string;
  readonly status: CheckStatus;
  readonly statusLabel: string;
  readonly details: readonly string[];
}

export interface DeliverabilityHealthProps {
  readonly rows: readonly DeliverabilityHealthRow[];
  readonly messages: MailingMessages;
  readonly classNames?: ClassNames<DeliverabilityHealthSlot>;
  readonly unstyled?: boolean;
}

const DEFAULT_CLASSES: Readonly<Record<DeliverabilityHealthSlot, string>> = {
  root: "sft:flex sft:flex-col sft:gap-4 sft:font-sans",
  title: "sft:m-0 sft:text-sm sft:font-medium sft:text-foreground",
  lead: "sft:m-0 sft:text-xs sft:text-muted",
  list: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-4 sft:p-0",
  item: "sft:flex sft:flex-col sft:gap-2",
  header: "sft:flex sft:flex-wrap sft:items-center sft:justify-between sft:gap-2",
  heading: "sft:m-0 sft:text-sm sft:font-medium sft:text-foreground",
  status: "sft:text-xs sft:font-medium",
  details: "sft:m-0 sft:flex sft:list-none sft:flex-col sft:gap-1 sft:p-0",
  detail: "sft:m-0 sft:text-xs sft:text-muted",
  empty: "sft:m-0 sft:text-sm sft:text-muted",
};

const STATUS_TONES: Readonly<Record<CheckStatus, string>> = {
  ok: "sft:text-success",
  warn: "sft:text-warning",
  bad: "sft:text-danger",
  "n/a": "sft:text-muted",
  unknown: "sft:text-muted",
};

/** The stored checks as rows of the section, the worst first. Throws on a database failure. */
export async function getDeliverabilityHealth(ctx: { readonly db: Queryable; readonly config: SoftureConfig }, messages: MailingMessages): Promise<DeliverabilityHealthRow[]> {
  const checks = await listDeliverabilityChecks(ctx);
  return checks.map((check) => toDeliverabilityHealthRow(check, messages, ctx.config));
}

/** One check in the app's copy: heading, status label and detail lines (value, finding, times). */
export function toDeliverabilityHealthRow(check: DeliverabilityCheck, messages: MailingMessages, config: Pick<SoftureConfig, "locale" | "timezone">): DeliverabilityHealthRow {
  const copy = messages.deliverability;
  const time = new Intl.DateTimeFormat(config.locale, { dateStyle: "medium", timeStyle: "short", timeZone: config.timezone });
  const percent = new Intl.NumberFormat(config.locale, { style: "percent", maximumFractionDigits: 2 });
  const details = [
    check.value === null || check.sample === null ? null : formatMessage(copy.value, { value: percent.format(check.value), sample: check.sample }),
    check.area === "rate" || check.area === "dmarc" ? null : formatMessage(copy.finding, { finding: check.finding }),
    formatMessage(copy.checkedAt, { time: time.format(check.checkedAt) }),
    formatMessage(copy.changedAt, { time: time.format(check.changedAt) }),
  ].filter((line): line is string => line !== null);
  return {
    checkId: check.checkId,
    heading: formatMessage(copy.heading[check.area], { name: check.name, subject: check.subject }),
    status: check.status,
    statusLabel: copy.status[check.status],
    details,
  };
}

export function DeliverabilityHealth({ rows, messages, classNames, unstyled }: DeliverabilityHealthProps) {
  const slot = createSlotClassGetter({ defaults: DEFAULT_CLASSES, classNames, unstyled });
  const copy = messages.deliverability;
  return (
    <section className={slot("root")}>
      <h2 className={slot("title")}>{copy.title}</h2>
      <p className={slot("lead")}>{copy.lead}</p>
      {rows.length === 0 ? (
        <p className={slot("empty")}>{copy.empty}</p>
      ) : (
        <ul className={slot("list")}>
          {rows.map((row) => (
            <li key={row.checkId} className={slot("item")}>
              <div className={slot("header")}>
                <p className={slot("heading")}>{row.heading}</p>
                <span className={[slot("status"), unstyled === true ? undefined : STATUS_TONES[row.status]].filter(Boolean).join(" ")}>{row.statusLabel}</span>
              </div>
              <ul className={slot("details")}>
                {row.details.map((line) => (
                  <li key={line} className={slot("detail")}>
                    {line}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
