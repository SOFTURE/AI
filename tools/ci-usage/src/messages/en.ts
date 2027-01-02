/** Copy of the CI usage report (Markdown, the issue and its comments). English, the only built-in language. */
export const en = {
  title: "CI usage report",
  /** `{from}` and `{to}` are UTC times, `{days}` the length of the period. */
  period: "Period: {from} to {to} UTC ({days} days). Generated {generated} UTC.",
  complete: "Status: complete.",
  partial: "Status: partial, some runs are not counted (see the notes of each repository).",
  howToRead:
    "Minutes are billable minutes: each job rounded up to a whole minute, reruns included. USD is the estimate at list price (public repositories pay nothing for standard GitHub runners; the plan's included minutes are not subtracted).",
  totalsHeading: "Totals",
  repository: "Repository",
  minutes: "Minutes",
  usd: "Est. USD",
  githubHosted: "GitHub-hosted",
  ubicloud: "Ubicloud",
  selfHosted: "Self-hosted",
  runs: "Runs",
  jobs: "Jobs",
  workflowsHeading: "Workflows",
  workflow: "Workflow",
  share: "Share",
  topJobsHeading: "Jobs that use the most minutes",
  job: "Job",
  runner: "Runner",
  count: "Count",
  p50: "p50 min",
  p95: "p95 min",
  longestHeading: "Longest single jobs",
  /** One list item; `{url}` links the job. */
  longestItem: "[{minutes} min]({url}) {workflow} / {job} on `{runner}`",
  billingHeading: "Billed by GitHub",
  sku: "SKU",
  gross: "Gross USD",
  net: "Net USD",
  notesHeading: "Notes",
  /** Runs still running when the report was made: counted next time. */
  running: "{count} runs were still running and are left out.",
  fromCache: "{count} of {total} runs came from the cache of earlier reports.",
  unknownPrice: "{minutes} minutes ran on runners without a known price (set the `prices` input to price them).",
  /** Jobs cancelled before a runner took them: GitHub bills nothing, but a long queue is worth seeing. */
  queuedJobs: "{count} jobs were cancelled in the queue before a runner took them; their {minutes} minutes of waiting are not billed and not counted.",
  /** Under the totals when Ubicloud minutes are estimated from the jobs; `{seconds}` is the teardown added per job. */
  ubicloudEstimate:
    "Ubicloud minutes are estimated: each job's run time plus {seconds} s of runner teardown, rounded up per job. Ubicloud bills the runner from the job's start until it is destroyed, so the real bill is higher; this is a lower bound. Set `ubicloud-project` and the `UBICLOUD_TOKEN` secret to read the invoice instead.",
  ubicloudMonthHeading: "Ubicloud this month",
  /** `{from}` and `{to}` are UTC times, `{usd}` and `{credit}` USD. */
  ubicloudMonthInvoice: "Billed by Ubicloud from {from} to {to} UTC: {minutes} runner minutes, {usd} USD, against the monthly credit of {credit} USD.",
  ubicloudMonthEstimate: "Estimated from the jobs from {from} to {to} UTC (a lower bound): {minutes} runner minutes, {usd} USD, against the monthly credit of {credit} USD.",
  ubicloudCreditLeft: "Credit left: {usd} USD.",
  ubicloudOverCredit: "Over the credit by {usd} USD.",
  ubicloudInvoiceTotals: "Invoice so far: {total} USD after {credit} USD of credit; Ubicloud projects {projected} USD for the month.",
  ubicloudMonthPartial: "Not every run of the month could be read (see the notes of each repository): the estimate is short.",
  error: "Not read: {error}",
  noRuns: "No finished runs in the period.",
  unknown: "unknown",
  /** Under the report; `{source}` lists the price pages, `{checkedOn}` the day they were read. */
  prices: "Prices: {source} (checked {checkedOn}){premium}.",
  premium: ", Ubicloud priced as premium",
  jsonSummary: "The report as JSON",
  jsonTooLong: "The JSON report is too long for this issue: it is in the run's artifact `ci-usage-report`.",
  issueIntro:
    "This issue is kept up to date by the ci-usage workflow (@softure-ai/ci-usage): its body is always the latest report, and every run adds a comment with its totals.",
  /** The comment one run adds; `{url}` is the run. */
  comment: "{from} to {to} UTC: {minutes} minutes, {usd} USD estimated, {runs} runs. [Run]({url})",
} as const;
