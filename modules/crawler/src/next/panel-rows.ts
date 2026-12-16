// The panel's rows from the overview: dates in the app's locale and time zone, copy from the module's messages.
import { formatMessage, type SoftureConfig } from "@softure-ai/core";
import type { CrawlerMessages } from "../messages/index.js";
import type { CrawlerOverview } from "../server/overview.js";
import type { CrawlerPanelSnapshot, CrawlerPanelSource } from "../ui/crawler-panel.js";

export interface CrawlerPanelData {
  readonly sources: readonly CrawlerPanelSource[];
  readonly snapshots: readonly CrawlerPanelSnapshot[];
}

export function toCrawlerPanelData(overview: CrawlerOverview, messages: CrawlerMessages, config: SoftureConfig): CrawlerPanelData {
  const format = new Intl.DateTimeFormat(config.locale, { dateStyle: "medium", timeStyle: "short", timeZone: config.timezone });
  const date = (value: Date) => format.format(value);
  const sources = overview.sources.map((source): CrawlerPanelSource => {
    const details = [formatMessage(messages.sources.fetcher, { fetcher: source.fetcher })];
    if (source.state === "paused") {
      const reason = source.pauseReason ?? "";
      details.push(
        source.pausedUntil === null
          ? formatMessage(messages.sources.pausedIndefinitely, { reason })
          : formatMessage(messages.sources.pausedUntil, { date: date(source.pausedUntil), reason }),
      );
    }
    details.push(formatMessage(messages.sources.queueDepth, { ...source.queueDepth }));
    details.push(formatMessage(messages.sources.taskCounts, { ...source.tasks }));
    if (source.lastBlockAt !== null && source.lastBlockReason !== null) {
      details.push(formatMessage(messages.sources.lastBlock, { date: date(source.lastBlockAt), reason: source.lastBlockReason, count: source.consecutiveBlocks }));
    }
    details.push(source.lastSuccessAt === null ? messages.sources.noPageYet : formatMessage(messages.sources.lastSuccess, { date: date(source.lastSuccessAt) }));
    return { name: source.name, state: source.state, stateLabel: messages.sources.states[source.state], details };
  });
  const snapshots = overview.snapshots.map((snapshot): CrawlerPanelSnapshot => {
    const details = snapshot.fetchedAt === null ? [] : [formatMessage(messages.snapshots.fetchedAt, { date: date(snapshot.fetchedAt) })];
    if (snapshot.parseError !== null) details.push(formatMessage(messages.snapshots.parseError, { code: snapshot.parseError }));
    return { taskId: snapshot.taskId, heading: `${snapshot.source} · ${snapshot.url}`, status: snapshot.status, statusLabel: messages.snapshots.status[snapshot.status], details };
  });
  return { sources, snapshots };
}
