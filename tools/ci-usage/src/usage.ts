// Billable minutes per job and their sums per repository, workflow and job name.
import { getMinutePrice, type PriceOptions } from "./prices.js";
import { classifyRunner, type Provider, type RunnerClass } from "./runner.js";

/** One job attempt as the collector hands it over, already narrowed from the API. */
export interface JobRecord {
  id: number;
  runId: number;
  runAttempt: number;
  name: string;
  workflowName: string;
  workflowPath: string;
  startedAt: string | null;
  completedAt: string | null;
  /** The run's last update; the end of a job that started but never recorded its completion. */
  runUpdatedAt: string;
  labels: string[];
  runnerGroupName: string | null;
  /** The runner that took the job; null or empty when none did (a job cancelled while it waited in the queue). */
  runnerName: string | null;
  htmlUrl: string;
}

const MINUTE_MS = 60_000;

/** Whether a runner took the job. GitHub sets `started_at` even on a job cancelled in the queue, so only this tells. */
export function hasRunner(job: Pick<JobRecord, "runnerName">): boolean {
  return job.runnerName !== null && job.runnerName !== "";
}

/**
 * Minutes from the job's start to its end (or the run's last update) plus `overheadSeconds`, rounded up; 0 when it has
 * no start or no time passed.
 */
function getElapsedMinutes(job: JobRecord, overheadSeconds = 0): number {
  if (job.startedAt === null) return 0;
  const start = Date.parse(job.startedAt);
  const end = Date.parse(job.completedAt ?? job.runUpdatedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.ceil((end - start + overheadSeconds * 1000) / MINUTE_MS);
}

/**
 * Billable minutes of one job: its run time rounded up to a whole minute, as GitHub and Ubicloud bill. A job that
 * never started, or that no runner took (cancelled in the queue), costs nothing; one that started without a recorded
 * end is billed up to the run's last update. `overheadSeconds` is added before the rounding (a runner's teardown).
 */
export function getJobMinutes(job: JobRecord, overheadSeconds = 0): number {
  return hasRunner(job) ? getElapsedMinutes(job, overheadSeconds) : 0;
}

/**
 * Seconds Ubicloud bills per job beyond the job's own start and end: it bills the runner from the job's start until the
 * runner is destroyed after the job. Calibrated below the gap measured against the Ubicloud console (#2191, about 45 s
 * a job), so an estimate with it stays a lower bound.
 */
export const DEFAULT_UBICLOUD_OVERHEAD_SECONDS = 30;

/**
 * One job per execution. After "Re-run failed jobs" GitHub lists every job of the earlier attempt again under the new
 * one, with a new id but the earlier runner, start and end; such a copy is the same execution and is dropped. A job
 * id seen twice is dropped too. Earlier attempts win, so a copy never replaces its original.
 */
export function dedupeJobs(jobs: readonly JobRecord[]): JobRecord[] {
  const ordered = [...jobs].sort((a, b) => a.runAttempt - b.runAttempt);
  const seen = new Set<string>();
  const kept: JobRecord[] = [];
  for (const job of ordered) {
    const keys = [`id:${String(job.id)}`];
    if (hasRunner(job)) keys.push(`run:${String(job.runId)}\u0000${job.runnerName ?? ""}\u0000${job.startedAt ?? ""}\u0000${job.completedAt ?? ""}`);
    if (keys.some((key) => seen.has(key))) continue;
    for (const key of keys) seen.add(key);
    kept.push(job);
  }
  return kept;
}

export interface Cost {
  minutes: number;
  /** Estimated USD; null when some minutes ran on a runner without a known price. */
  usd: number | null;
  /** Minutes on runners without a known price, included in `minutes`. */
  unpricedMinutes: number;
}

export interface JobUsage extends Cost {
  name: string;
  runner: string;
  provider: Provider;
  count: number;
  p50Minutes: number;
  p95Minutes: number;
}

export interface WorkflowUsage extends Cost {
  name: string;
  path: string;
  runs: number;
  jobs: number;
  /** Share of the repository's minutes, 0..1. */
  share: number;
  byJob: JobUsage[];
}

export interface LongJob {
  workflow: string;
  job: string;
  runner: string;
  minutes: number;
  url: string;
}

export interface RepositoryUsage extends Cost {
  repository: string;
  runs: number;
  jobs: number;
  byProvider: Record<Provider, Cost>;
  byWorkflow: WorkflowUsage[];
  longestJobs: LongJob[];
  /** Jobs that started but no runner took (cancelled in the queue), and their minutes of waiting; never billed. */
  queuedJobs: { count: number; minutes: number };
}

const LONGEST_JOBS = 10;

function emptyCost(): Cost {
  return { minutes: 0, usd: 0, unpricedMinutes: 0 };
}

function addCost(total: Cost, minutes: number, price: number | null): void {
  total.minutes += minutes;
  if (price === null) {
    total.unpricedMinutes += minutes;
    if (minutes > 0) total.usd = null;
  } else if (total.usd !== null) {
    total.usd += minutes * price;
  }
}

function roundUsd(cost: Cost): void {
  if (cost.usd !== null) cost.usd = Math.round(cost.usd * 10_000) / 10_000;
}

/** Nearest-rank percentile of sorted minutes; 0 for an empty list. */
export function getPercentile(sorted: readonly number[], percentile: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.max(1, Math.ceil((percentile / 100) * sorted.length));
  return sorted[rank - 1] ?? 0;
}

interface JobBucket {
  cost: Cost;
  runner: RunnerClass;
  durations: number[];
}

interface WorkflowBucket {
  cost: Cost;
  name: string;
  runIds: Set<number>;
  jobs: number;
  byJob: Map<string, JobBucket>;
}

/** Names of GitHub's built-in dynamic workflows, which carry no stable name of their own. */
const DYNAMIC_WORKFLOW_NAMES: Record<string, string> = {
  "dynamic/github-code-scanning/codeql": "CodeQL (default setup)",
  "dynamic/dependabot/dependabot-updates": "Dependabot updates",
  "dynamic/copilot-pull-request-reviewer/copilot-pull-request-reviewer": "Copilot code review",
  "dynamic/copilot-swe-agent/copilot": "Copilot coding agent",
  "dynamic/pages/pages-build-deployment": "Pages build and deployment",
};

/**
 * The name a workflow is reported under. A `dynamic/...` workflow (CodeQL default setup, Dependabot and the like)
 * takes its run's title as its name, which changes from run to run, so it is named after its path instead.
 */
export function getWorkflowName(job: Pick<JobRecord, "workflowName" | "workflowPath">): string {
  if (!job.workflowPath.startsWith("dynamic/")) return job.workflowName;
  return DYNAMIC_WORKFLOW_NAMES[job.workflowPath] ?? job.workflowPath;
}

/**
 * Sums the jobs of one repository, each execution once (see `dedupeJobs`); workflows and their jobs are sorted by
 * minutes, most first.
 */
export function summarizeUsage(repository: string, allJobs: readonly JobRecord[], options: PriceOptions): RepositoryUsage {
  const jobs = dedupeJobs(allJobs);
  const total = emptyCost();
  const byProvider: Record<Provider, Cost> = { "github-hosted": emptyCost(), ubicloud: emptyCost(), "self-hosted": emptyCost() };
  const workflows = new Map<string, WorkflowBucket>();
  const runIds = new Set<number>();
  const longest: LongJob[] = [];
  const queuedJobs = { count: 0, minutes: 0 };

  for (const job of jobs) {
    if (job.startedAt !== null && !hasRunner(job)) {
      queuedJobs.count += 1;
      queuedJobs.minutes += getElapsedMinutes(job);
    }
    const runner = classifyRunner({ labels: job.labels, runnerGroupName: job.runnerGroupName });
    const minutes = getJobMinutes(job, runner.provider === "ubicloud" ? (options.ubicloudOverheadSeconds ?? DEFAULT_UBICLOUD_OVERHEAD_SECONDS) : 0);
    const price = getMinutePrice(runner, options);
    runIds.add(job.runId);
    addCost(total, minutes, price);
    addCost(byProvider[runner.provider], minutes, price);

    const workflow: WorkflowBucket = workflows.get(job.workflowPath) ?? { cost: emptyCost(), name: getWorkflowName(job), runIds: new Set<number>(), jobs: 0, byJob: new Map<string, JobBucket>() };
    workflows.set(job.workflowPath, workflow);
    workflow.runIds.add(job.runId);
    workflow.jobs += 1;
    addCost(workflow.cost, minutes, price);

    const key = `${job.name}\u0000${runner.label}`;
    const bucket: JobBucket = workflow.byJob.get(key) ?? { cost: emptyCost(), runner, durations: [] };
    workflow.byJob.set(key, bucket);
    bucket.durations.push(minutes);
    addCost(bucket.cost, minutes, price);

    if (minutes > 0) longest.push({ workflow: getWorkflowName(job), job: job.name, runner: runner.label, minutes, url: job.htmlUrl });
  }

  const byWorkflow: WorkflowUsage[] = [...workflows.entries()].map(([path, bucket]) => {
    roundUsd(bucket.cost);
    const byJob: JobUsage[] = [...bucket.byJob.entries()].map(([key, jobBucket]) => {
      roundUsd(jobBucket.cost);
      const sorted = [...jobBucket.durations].sort((a, b) => a - b);
      return {
        name: key.split("\u0000")[0] ?? key,
        runner: jobBucket.runner.label,
        provider: jobBucket.runner.provider,
        count: sorted.length,
        p50Minutes: getPercentile(sorted, 50),
        p95Minutes: getPercentile(sorted, 95),
        ...jobBucket.cost,
      };
    });
    byJob.sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
    return {
      name: bucket.name,
      path,
      runs: bucket.runIds.size,
      jobs: bucket.jobs,
      share: total.minutes === 0 ? 0 : Math.round((bucket.cost.minutes / total.minutes) * 1000) / 1000,
      byJob,
      ...bucket.cost,
    };
  });
  byWorkflow.sort((a, b) => b.minutes - a.minutes || a.path.localeCompare(b.path));
  roundUsd(total);
  for (const cost of Object.values(byProvider)) roundUsd(cost);
  longest.sort((a, b) => b.minutes - a.minutes || a.url.localeCompare(b.url));

  return {
    repository,
    runs: runIds.size,
    jobs: jobs.length,
    ...total,
    byProvider,
    byWorkflow,
    longestJobs: longest.slice(0, LONGEST_JOBS),
    queuedJobs,
  };
}
