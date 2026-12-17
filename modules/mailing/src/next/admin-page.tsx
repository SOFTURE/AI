// The admin page, ready to mount with one line: `export { MailingPage as default } from "@softure-ai/mailing/next"`
// in `app/admin/mailing/page.tsx`. A server component: anyone without the panel role, signed in or not, gets Next's
// "not found", and so does everyone while the app has not passed `panelGuard`. It shows one-to-one mail (mailboxes,
// queue, replies) and the deliverability checks; an app with its own admin shell composes the same parts.
import { getSoftureConfig } from "@softure-ai/core/next";
import { Card } from "@softure-ai/ui";
import { notFound } from "next/navigation";
import { getMailingOptions, getMailingRoutes } from "../server/options.js";
import { getOutreachOverview, listOutreachQueue, listOutreachReplies } from "../server/outreach-admin.js";
import { cancelOutreachAction } from "./admin-actions.js";
import { getMailingContext } from "./context.js";
import { DeliverabilityHealth, getDeliverabilityHealth } from "./deliverability-health.js";
import { getMailingMessages } from "./messages.js";
import { OutreachPanel } from "./outreach-panel.js";
import { getOutreachStatusFilter, toOutreachPanelData } from "./outreach-panel-rows.js";

const LAYOUT_CLASS = "sft:mx-auto sft:box-border sft:w-full sft:sm:max-w-3xl sft:px-4 sft:py-4 sft:flex sft:flex-col sft:gap-4";
const QUEUE_LIMIT = 100;
const REPLIES_LIMIT = 30;

export interface MailingPageProps {
  readonly searchParams?: Promise<Readonly<Record<string, string | readonly string[] | undefined>>>;
}

export async function MailingPage({ searchParams }: MailingPageProps = {}) {
  const config = getSoftureConfig();
  const options = getMailingOptions(config);
  if (options.panelGuard === undefined) notFound();
  await options.panelGuard.requireRole(options.panelRole);

  const status = getOutreachStatusFilter((await searchParams) ?? {});
  const ctx = await getMailingContext(config);
  const messages = getMailingMessages(config);
  const [mailboxes, queue, replies, deliverability] = await Promise.all([
    getOutreachOverview(ctx),
    listOutreachQueue(ctx, { limit: QUEUE_LIMIT, ...(status === null ? {} : { status }) }),
    listOutreachReplies(ctx, { limit: REPLIES_LIMIT }),
    getDeliverabilityHealth(ctx, messages),
  ]);
  const data = toOutreachPanelData({ mailboxes, queue, replies, status }, { messages, config, panel: getMailingRoutes(config).panel });
  return (
    <main className={LAYOUT_CLASS}>
      <Card title={messages.admin.title} subtitle={messages.admin.lead}>
        <OutreachPanel {...data} cancel={cancelOutreachAction} messages={messages} />
      </Card>
      <Card>
        <DeliverabilityHealth rows={deliverability} messages={messages} />
      </Card>
    </main>
  );
}
