// The options an app passes to `crawler({ ... })` in softure.config.ts, parsed at startup. Sources are not options:
// they carry a parse function, so the app defines them in code (`defineCrawlSources`) and hands them to the queues
// and the worker's handlers.
import type { Err, ErrorCode, Ok } from "@softure-ai/core";
import { z } from "zod";
import type { CrawlSources } from "./sources.js";

const DAY_SECONDS = 24 * 60 * 60;
const MIB = 1024 * 1024;
const ROLE_NAME_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;

export const DEFAULT_USER_AGENT = "Mozilla/5.0 (compatible; softure-ai-crawler)";

/**
 * The role check of the admin page: `{ requireRole, authorizeRole }` from `@softure-ai/auth/next`. Injected, because
 * the page must not pull auth into apps that only crawl from a worker.
 */
export interface CrawlerPanelGuard {
  readonly requireRole: (role: string) => Promise<unknown>;
  readonly authorizeRole: (role: string) => Promise<Ok<unknown> | Err<ErrorCode>>;
}

function isCrawlSources(value: unknown): value is CrawlSources {
  if (typeof value !== "object" || value === null) return false;
  return Object.values(value).every((source: unknown) => {
    if (typeof source !== "object" || source === null) return false;
    const fields = source as Partial<Record<"name" | "queue" | "parse", unknown>>;
    return typeof fields.name === "string" && typeof fields.queue === "string" && typeof fields.parse === "function";
  });
}

function isPanelGuard(value: unknown): value is CrawlerPanelGuard {
  if (typeof value !== "object" || value === null) return false;
  const guard = value as Partial<Record<keyof CrawlerPanelGuard, unknown>>;
  return typeof guard.requireRole === "function" && typeof guard.authorizeRole === "function";
}

const portSchema = z.number().int().min(1).max(65_535);

export const crawlerOptionsSchema = z.strictObject({
  /** The `user-agent` of every fetch and the name looked up in robots.txt (its first word, before `/`). */
  userAgent: z.string().min(1).max(300).default(DEFAULT_USER_AGENT),
  robots: z
    .strictObject({
      /** Skip a URL that the site's robots.txt disallows (the task ends `unavailable`); a source may opt out. */
      honour: z.boolean().default(true),
      /** How long a site's robots.txt is kept in the worker's memory. */
      cacheSeconds: z.number().int().min(60).max(DAY_SECONDS).default(3600),
    })
    .prefault({}),
  http: z
    .strictObject({
      /** The longest the HTTP fetcher waits for one page, redirects and body included. */
      timeoutMs: z.number().int().min(1000).max(5 * 60_000).default(30_000),
      /** The most body bytes kept, after decompression; a longer page is cut. */
      maxBytes: z.number().int().min(1024).max(100 * MIB).default(5 * MIB),
      /** Ports a URL and its redirects may name. */
      allowedPorts: z.array(portSchema).min(1).default([80, 443]),
    })
    .prefault({}),
  snapshots: z
    .strictObject({
      /** How long a stored page is kept in `files`; a re-fetch with the same content extends it. */
      ttlSeconds: z
        .number()
        .int()
        .min(60)
        .max(3650 * DAY_SECONDS)
        .default(30 * DAY_SECONDS),
    })
    .prefault({}),
  /** The app's sources (`defineCrawlSources`), for the admin page; the worker and `enqueueCrawl` take them directly. */
  sources: z.custom<CrawlSources>(isCrawlSources, "must be the result of defineCrawlSources({ ... })").optional(),
  /** The auth role that may open the admin page. */
  panelRole: z.string().regex(ROLE_NAME_PATTERN, "must be a role name such as admin").default("admin"),
  /** The page's role check; without it the page is "not found" for everyone. */
  panelGuard: z.custom<CrawlerPanelGuard>(isPanelGuard, "must be { requireRole, authorizeRole } from @softure-ai/auth/next").optional(),
});

export type CrawlerOptionsInput = z.input<typeof crawlerOptionsSchema>;
export type CrawlerOptions = z.output<typeof crawlerOptionsSchema>;
