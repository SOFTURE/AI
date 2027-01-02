// What Ubicloud bills for GitHub runners this month, from its invoice API, and the month-to-date cost set against the
// monthly credit. Optional: it needs the Ubicloud project id and a personal access token; without them the report
// estimates the month from the jobs (a lower bound, see DEFAULT_UBICLOUD_OVERHEAD_SECONDS).
import { z } from "zod";
import type { FetchLike } from "./github.js";

export const UBICLOUD_API_URL = "https://api.ubicloud.com";
/** The monthly credit a Ubicloud account gets, in USD; `--ubicloud-credit` changes it. */
export const DEFAULT_UBICLOUD_CREDIT = 2.5;
const RUNNER_MINUTES = "GitHubRunnerMinutes";
const PROJECT_ID = /^[a-z0-9]{26}$/;

const ITEM = z.object({
  resource_type: z.string(),
  resource_family: z.string().nullable().optional(),
  amount: z.number(),
  cost: z.number(),
});

const INVOICE = z.object({
  begin_time: z.string(),
  end_time: z.string(),
  subtotal: z.number(),
  discount: z.number(),
  credit: z.number(),
  total: z.number(),
  projected_total: z.number().nullable().optional(),
  items: z.array(ITEM).optional(),
});

export interface UbicloudInvoice {
  from: string;
  to: string;
  /** Runner minutes billed so far this month, every size together. */
  runnerMinutes: number;
  /** USD of those minutes before discount and credit. */
  runnerUsd: number;
  subtotal: number;
  discount: number;
  /** Credit the invoice applied so far. */
  credit: number;
  total: number;
  /** Ubicloud's projection of the month's total; null when it gives none. */
  projectedTotal: number | null;
}

export type UbicloudInvoiceResult = { ok: true; invoice: UbicloudInvoice } | { ok: false; error: string };

/** Checks a Ubicloud project id (a 26-character ubid, such as `pj...`); null when it is fine. */
export function checkUbicloudProject(value: string): string | null {
  return PROJECT_ID.test(value) ? null : `--ubicloud-project must be a Ubicloud project id (26 lowercase letters and digits), not "${value}"`;
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export interface UbicloudInvoiceOptions {
  token: string;
  projectId: string;
  fetch?: FetchLike;
  baseUrl?: string;
}

/** Reads the project's current (month-to-date) invoice and sums its GitHub runner minutes. */
export async function getUbicloudInvoice(options: UbicloudInvoiceOptions): Promise<UbicloudInvoiceResult> {
  const fetchJson = options.fetch ?? ((url, init) => fetch(url, init));
  const path = `/project/${options.projectId}/billing/invoice/current`;
  // The path, never the token, names the request in every message.
  const name = `Ubicloud GET ${path}`;
  let response: Response;
  try {
    response = await fetchJson(`${options.baseUrl ?? UBICLOUD_API_URL}${path}`, {
      method: "GET",
      headers: { accept: "application/json", authorization: `Bearer ${options.token}`, "user-agent": "softure-ci-usage" },
    });
  } catch (error) {
    return { ok: false, error: `${name} failed: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (!response.ok) return { ok: false, error: `${name} answered ${String(response.status)}` };
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: `${name} answered with a body that is not JSON` };
  }
  const parsed = INVOICE.safeParse(data);
  if (!parsed.success) return { ok: false, error: `${name} answered an unexpected shape` };
  const runners = (parsed.data.items ?? []).filter((item) => item.resource_type === RUNNER_MINUTES);
  return {
    ok: true,
    invoice: {
      from: parsed.data.begin_time,
      to: parsed.data.end_time,
      runnerMinutes: runners.reduce((sum, item) => sum + item.amount, 0),
      runnerUsd: round(runners.reduce((sum, item) => sum + item.cost, 0)),
      subtotal: parsed.data.subtotal,
      discount: parsed.data.discount,
      credit: parsed.data.credit,
      total: parsed.data.total,
      projectedTotal: parsed.data.projected_total ?? null,
    },
  };
}

/** The Ubicloud month to date in the report: billed (invoice) or estimated from the jobs (a lower bound). */
export interface UbicloudMonth {
  source: "invoice" | "estimate";
  from: string;
  to: string;
  minutes: number;
  usd: number;
  /** The monthly credit the cost is set against. */
  credit: number;
  /** Credit left after the cost, 0 once it is used up. */
  creditLeft: number;
  /** USD beyond the credit, 0 while the credit covers the month. */
  overCredit: number;
  /** An estimate whose month could not be read whole (see the repositories' notes). */
  partial: boolean;
  /** The invoice's own totals when the source is the invoice. */
  invoice: Pick<UbicloudInvoice, "subtotal" | "discount" | "credit" | "total" | "projectedTotal"> | null;
}

export interface UbicloudMonthInput {
  source: UbicloudMonth["source"];
  from: string;
  to: string;
  minutes: number;
  usd: number;
  credit: number;
  partial?: boolean;
  invoice?: UbicloudMonth["invoice"];
}

/** One spelling for every time in the report (`...:00.000Z`), whatever the source wrote. */
function toIsoTime(value: string): string {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : value;
}

/** Sets a month's cost against the credit. */
export function buildUbicloudMonth(input: UbicloudMonthInput): UbicloudMonth {
  const usd = round(input.usd);
  return {
    source: input.source,
    from: toIsoTime(input.from),
    to: toIsoTime(input.to),
    minutes: input.minutes,
    usd,
    credit: input.credit,
    creditLeft: round(Math.max(0, input.credit - usd)),
    overCredit: round(Math.max(0, usd - input.credit)),
    partial: input.partial ?? false,
    invoice: input.invoice ?? null,
  };
}

/** The first moment of `date`'s UTC month. */
export function getMonthStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}
