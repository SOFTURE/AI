"use client";

// A nav badge's data: the pending draft counts from the module's counts route, read on mount, every `intervalMs`
// and whenever the window gets focus again. A failed read keeps the last counts and sets `hasError`.
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { DraftCounts } from "../contract.js";

const countsSchema = z.object({ total: z.number().int().min(0), byKind: z.record(z.string(), z.number().int().min(0)) });

export interface UseDraftCountsOptions {
  /** The counts route, e.g. `/api/softure/drafts/counts` (`getDraftsRoutes(config).counts`). */
  readonly url: string;
  /** How often to read again; default a minute, 0 reads only on mount and focus. */
  readonly intervalMs?: number;
  /** Replaces `fetch`, e.g. in tests. */
  readonly fetcher?: (url: string, init: RequestInit) => Promise<Response>;
}

export interface DraftCountsState {
  /** Null until the first read succeeds. */
  readonly counts: DraftCounts | null;
  readonly hasError: boolean;
  /** Reads again now, e.g. after the app approved a draft elsewhere. */
  readonly refresh: () => Promise<void>;
}

export function useDraftCounts({ url, intervalMs = 60_000, fetcher }: UseDraftCountsOptions): DraftCountsState {
  const [counts, setCounts] = useState<DraftCounts | null>(null);
  const [hasError, setHasError] = useState(false);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const refresh = useCallback(async () => {
    try {
      const read = fetcherRef.current ?? ((target: string, init: RequestInit) => fetch(target, init));
      const response = await read(url, { headers: { accept: "application/json" }, cache: "no-store", credentials: "same-origin" });
      const parsed = response.ok ? countsSchema.safeParse(await response.json()) : undefined;
      if (parsed?.success !== true) {
        setHasError(true);
        return;
      }
      setCounts(parsed.data);
      setHasError(false);
    } catch {
      // Offline or a dropped connection: keep the last counts; the next read tries again.
      setHasError(true);
    }
  }, [url]);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    const timer = intervalMs > 0 ? window.setInterval(() => void refresh(), intervalMs) : undefined;
    return () => {
      window.removeEventListener("focus", onFocus);
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [refresh, intervalMs]);

  return { counts, hasError, refresh };
}
