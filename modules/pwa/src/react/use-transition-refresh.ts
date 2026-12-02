"use client";

import { useCallback, useEffect, useRef, useTransition } from "react";

interface Waiter {
  readonly resolve: () => void;
  readonly reject: (error: unknown) => void;
}

/**
 * Wraps a refresh that only updates React state (a Next.js app's `router.refresh`) in a transition and returns a stable
 * `() => Promise<void>` that settles once the transition has committed: the page keeps showing while its data is read
 * again, and the promise says when the new data is on screen. Hand it to `usePullToRefresh({ onRefresh })` for a soft
 * pull to refresh instead of `location.reload()`. The latest `refresh` is called; a refresh that throws rejects with that error (wrapped in an `Error` when it is not one); an
 * unmount resolves whatever still waits, so a caller never hangs.
 */
export function useTransitionRefresh(refresh: () => void): () => Promise<void> {
  const [isPending, startTransition] = useTransition();
  const latestRefresh = useRef(refresh);
  const waiters = useRef<Waiter[]>([]);

  useEffect(() => {
    latestRefresh.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (isPending) return;
    for (const waiter of waiters.current.splice(0)) waiter.resolve();
  }, [isPending]);

  useEffect(
    () => () => {
      for (const waiter of waiters.current.splice(0)) waiter.resolve();
    },
    [],
  );

  return useCallback(
    () =>
      new Promise<void>((resolve, reject) => {
        const waiter: Waiter = { resolve, reject };
        waiters.current.push(waiter);
        startTransition(() => {
          try {
            latestRefresh.current();
          } catch (error) {
            waiters.current = waiters.current.filter((candidate) => candidate !== waiter);
            reject(error instanceof Error ? error : new Error(`refresh failed: ${String(error)}`));
          }
        });
      }),
    [],
  );
}
