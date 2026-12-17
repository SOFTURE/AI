// The admin page, ready to mount with one line: `export { CrawlerPage as default } from "@softure-ai/crawler/next"`.
// A server component: anyone without the panel role, signed in or not, gets Next's "not found", and so does everyone
// while the app has passed no `panelGuard` or no `sources` to `crawler({ ... })`.
import { getSoftureConfig } from "@softure-ai/core/next";
import { Card } from "@softure-ai/ui";
import { notFound } from "next/navigation";
import { getCrawlerOptions } from "../server/options.js";
import { getCrawlerOverview } from "../server/overview.js";
import { CrawlerPanel } from "../ui/crawler-panel.js";
import { getCrawlerContext } from "./context.js";
import { getCrawlerMessages } from "./messages.js";
import { toCrawlerPanelData } from "./panel-rows.js";

const LAYOUT_CLASS = "sft:mx-auto sft:box-border sft:w-full sft:sm:max-w-3xl sft:px-4 sft:py-4";
const SNAPSHOTS_LIMIT = 30;

export async function CrawlerPage() {
  const config = getSoftureConfig();
  const options = getCrawlerOptions(config);
  if (options.panelGuard === undefined || options.sources === undefined) notFound();
  await options.panelGuard.requireRole(options.panelRole);

  const messages = getCrawlerMessages(config);
  const ctx = await getCrawlerContext(config);
  const overview = await getCrawlerOverview(ctx, options.sources, { snapshots: SNAPSHOTS_LIMIT });
  const data = toCrawlerPanelData(overview, messages, config);
  return (
    <main className={LAYOUT_CLASS}>
      <Card title={messages.page.title} subtitle={messages.page.lead}>
        <CrawlerPanel {...data} messages={messages} />
      </Card>
    </main>
  );
}
