// The admin page, ready to mount with one line:
// `export { EntityResolutionAdminPage as default } from "@softure-ai/entity-resolution/next"` at `routes.admin`.
// A server component: it reads the config and the session, and renders the lists from `../ui`.
import { requireRole } from "@softure-ai/auth/next";
import { formatMessage, type SoftureConfig } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { Card } from "@softure-ai/ui";
import type { EntityCard, ReviewItem, SuspiciousEntity } from "../contract.js";
import type { EntityResolutionMessages } from "../messages/index.js";
import { findSuspiciousEntities, listRecentMerges, listReviewQueue, type RecentMerge } from "../server/queries.js";
import { getEntityResolutionOptions } from "../server/store.js";
import { MergeHistory, type MergeHistoryRow } from "../ui/merge-history.js";
import { ReviewQueue, type ReviewQueueRow, type ReviewSideRow } from "../ui/review-queue.js";
import { SuspiciousList, type SuspiciousRow } from "../ui/suspicious-list.js";
import { acceptReviewAction, rejectReviewAction, undoMergeAction } from "./actions.js";
import { getEntityResolutionContext, getEntityResolutionMessages } from "./context.js";

const LAYOUT_CLASS = "sft:mx-auto sft:box-border sft:flex sft:w-full sft:flex-col sft:gap-4 sft:px-4 sft:py-4";
const HEADING_CLASS = "sft:m-0 sft:font-heading sft:text-2xl sft:font-bold sft:text-foreground";
const LEAD_CLASS = "sft:m-0 sft:font-sans sft:text-sm sft:text-muted";

export interface EntityResolutionAdminPageProps {
  /**
   * The page's `<h1>`, first in `<main>`: `admin.heading` of the messages by default, this text instead, or none with
   * `null` (for an app whose frame renders the page heading).
   */
  readonly heading?: string | null;
  /** One paragraph right after the `<h1>` that says what the page is for; none by default. */
  readonly lead?: string | null;
}

function formatScore(score: number): string {
  return score.toFixed(2);
}

function getCardTitle(card: EntityCard, messages: EntityResolutionMessages): string {
  return card.names.length === 0 ? messages.admin.unnamed : card.names.join(" | ");
}

function toSideRow(card: EntityCard, messages: EntityResolutionMessages): ReviewSideRow {
  return {
    title: getCardTitle(card, messages),
    lines: [...card.addresses, ...card.keys.map((key) => `${key.type}: ${key.value}`), card.sources.join(", ")].filter((line) => line !== ""),
  };
}

export function toReviewRow(item: ReviewItem, messages: EntityResolutionMessages): ReviewQueueRow {
  const names = { left: getCardTitle(item.left, messages), right: getCardTitle(item.right, messages) };
  return {
    id: item.id,
    title: `${formatMessage(messages.admin.review.score, { score: formatScore(item.score) })} · ${item.reason}`,
    left: toSideRow(item.left, messages),
    right: toSideRow(item.right, messages),
    acceptLabel: formatMessage(messages.admin.review.acceptLabel, names),
    rejectLabel: formatMessage(messages.admin.review.rejectLabel, names),
  };
}

export function toMergeRow(merge: RecentMerge, messages: EntityResolutionMessages, config: SoftureConfig): MergeHistoryRow {
  const copy = messages.admin.merges;
  const survivor = merge.entityName ?? messages.admin.unnamed;
  const title =
    merge.action === "merge" ? formatMessage(copy.merge, { survivor, absorbed: merge.otherEntityName ?? messages.admin.unnamed }) : formatMessage(copy.attach, { survivor });
  const when = new Intl.DateTimeFormat(config.locale, { dateStyle: "medium", timeStyle: "short", timeZone: config.timezone }).format(merge.createdAt);
  const how = [messages.admin.methods[merge.method], merge.score === null ? null : formatScore(merge.score), when].filter((part) => part !== null).join(" · ");
  return {
    id: merge.id,
    title,
    details: merge.reason === null ? [how] : [how, merge.reason],
    undoLabel: merge.undoneAt === null ? formatMessage(copy.undoLabel, { summary: title }) : null,
  };
}

export function toSuspiciousRow(entity: SuspiciousEntity, messages: EntityResolutionMessages): SuspiciousRow {
  return {
    id: `${entity.entityId}:${entity.keyType}`,
    title: entity.name ?? messages.admin.unnamed,
    details: formatMessage(messages.admin.suspicious.details, { count: String(entity.distinctValues), type: entity.keyType, observations: String(entity.observations) }),
  };
}

/**
 * The admin page of entity resolution: the review queue (Same merges, Different remembers the pair), the recent
 * merges and attaches with Undo, and the suspicious entities. Anyone without the role of
 * `entityResolution({ adminRole })`, signed in or not, gets Next's "not found".
 */
export async function EntityResolutionAdminPage({ heading, lead }: EntityResolutionAdminPageProps) {
  const config = getSoftureConfig();
  await requireRole(getEntityResolutionOptions(config).adminRole);
  const messages = getEntityResolutionMessages(config);
  const ctx = await getEntityResolutionContext(config);
  const [reviews, merges, suspicious] = await Promise.all([listReviewQueue(ctx), listRecentMerges(ctx), findSuspiciousEntities(ctx)]);
  const headingText = heading === undefined ? messages.admin.heading : heading;
  return (
    <main className={LAYOUT_CLASS}>
      {headingText === null ? null : <h1 className={HEADING_CLASS}>{headingText}</h1>}
      {lead === undefined || lead === null ? null : <p className={LEAD_CLASS}>{lead}</p>}
      <Card title={messages.admin.review.title} subtitle={messages.admin.review.lead}>
        <ReviewQueue rows={reviews.map((item) => toReviewRow(item, messages))} acceptAction={acceptReviewAction} rejectAction={rejectReviewAction} messages={messages} />
      </Card>
      <Card title={messages.admin.merges.title} subtitle={messages.admin.merges.lead}>
        <MergeHistory rows={merges.map((merge) => toMergeRow(merge, messages, config))} undoAction={undoMergeAction} messages={messages} />
      </Card>
      <Card title={messages.admin.suspicious.title} subtitle={messages.admin.suspicious.lead}>
        <SuspiciousList rows={suspicious.map((entity) => toSuspiciousRow(entity, messages))} messages={messages} />
      </Card>
    </main>
  );
}
