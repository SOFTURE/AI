// The inbox and the draft pages, ready to mount with one line each:
// `export { DraftsPage as default } from "@softure-ai/drafts/next"` in `app/drafts/page.tsx` and
// `export { DraftPage as default } from "@softure-ai/drafts/next"` in `app/drafts/[id]/page.tsx`.
// Server components: anyone without the panel role, signed in or not, gets Next's "not found", and so does everyone
// while the app has not passed `panelGuard`. An app with its own page shell composes the same parts (README §4).
import { getSoftureConfig } from "@softure-ai/core/next";
import { Card } from "@softure-ai/ui";
import { notFound } from "next/navigation";
import { countPendingDrafts, getDraft, listDrafts } from "../server/drafts.js";
import { getDraftsMessages, getDraftsOptions, getDraftsRoutes } from "../server/options.js";
import { DraftView } from "../ui/draft-view.js";
import { DraftsInbox } from "../ui/drafts-inbox.js";
import { approveDraftAction, editDraftAction, rejectDraftAction, reviseDraftAction } from "./actions.js";
import { getDraftsContext } from "./context.js";
import { toDraftsInboxCounters, toDraftsInboxRows, toDraftView } from "./view.js";

const LAYOUT_CLASS = "sft:mx-auto sft:box-border sft:w-full sft:sm:max-w-3xl sft:px-4 sft:py-4";
const INBOX_LIMIT = 200;

export interface DraftsPageProps {
  readonly searchParams?: Promise<Readonly<Record<string, string | readonly string[] | undefined>>>;
}

export async function DraftsPage({ searchParams }: DraftsPageProps = {}) {
  const config = getSoftureConfig();
  const options = getDraftsOptions(config);
  if (options.panelGuard === undefined) notFound();
  await options.panelGuard.requireRole(options.panelRole);
  const params = (await searchParams) ?? {};
  const requested = typeof params.kind === "string" ? params.kind : null;
  const kind = requested !== null && Object.hasOwn(options.kinds, requested) ? requested : null;
  const ctx = await getDraftsContext(config);
  const messages = getDraftsMessages(config);
  const { inbox } = getDraftsRoutes(config);
  const [counts, waiting] = await Promise.all([countPendingDrafts(ctx), listDrafts(ctx, { limit: INBOX_LIMIT, ...(kind === null ? {} : { kind }) })]);
  return (
    <main className={LAYOUT_CLASS}>
      <Card title={messages.inbox.title} subtitle={messages.inbox.lead}>
        <DraftsInbox counters={toDraftsInboxCounters(counts, kind, { messages, inbox })} rows={toDraftsInboxRows(waiting, { messages, config, inbox })} messages={messages} />
      </Card>
    </main>
  );
}

export interface DraftPageProps {
  readonly params: Promise<{ readonly id: string }>;
}

export async function DraftPage({ params }: DraftPageProps) {
  const config = getSoftureConfig();
  const options = getDraftsOptions(config);
  if (options.panelGuard === undefined) notFound();
  await options.panelGuard.requireRole(options.panelRole);
  const { id } = await params;
  const draft = await getDraft(await getDraftsContext(config), id);
  if (draft === null) notFound();
  const messages = getDraftsMessages(config);
  const view = toDraftView(draft, { messages, config, inbox: getDraftsRoutes(config).inbox });
  return (
    <main className={LAYOUT_CLASS}>
      <Card title={view.heading} subtitle={view.statusLabel}>
        <DraftView draft={view} actions={{ edit: editDraftAction, revise: reviseDraftAction, approve: approveDraftAction, reject: rejectDraftAction }} messages={messages} />
      </Card>
    </main>
  );
}
