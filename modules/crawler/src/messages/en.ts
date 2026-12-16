export const en = {
  page: {
    title: "Crawler",
    lead: "Sources, their pauses and the newest stored pages.",
  },
  sources: {
    title: "Sources",
    empty: "No sources are defined.",
    fetcher: "Fetcher: {fetcher}",
    pausedUntil: "Paused until {date}: {reason}",
    pausedIndefinitely: "Paused until resumed: {reason}",
    queueDepth: "Queue: {pending} waiting, {running} at work",
    taskCounts: "Tasks: {pending} pending · {done} done · {unavailable} unavailable · {failed} failed",
    lastBlock: "Last block on {date}: {reason} ({count} in a row)",
    lastSuccess: "Last page on {date}",
    noPageYet: "No page fetched yet",
    states: {
      running: "Running",
      paused: "Paused",
      idle: "Idle",
    },
  },
  snapshots: {
    title: "Newest snapshots",
    empty: "No page has been stored yet.",
    fetchedAt: "Fetched on {date}",
    status: {
      pending: "Pending",
      done: "Done",
      unavailable: "Unavailable",
      failed: "Failed",
    },
    parseError: "Parse error: {code}",
  },
};

export type CrawlerMessages = typeof en;
