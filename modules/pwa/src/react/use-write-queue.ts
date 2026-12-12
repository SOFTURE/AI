"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useIsOnline } from "./use-is-online.js";
import {
  createWriteQueue,
  EMPTY_WRITE_QUEUE_SNAPSHOT,
  type EnqueueResult,
  type PendingWrite,
  type WriteQueueEnvironment,
  type WriteQueueSnapshot,
  type WriteSendOutcome,
} from "./write-queue.js";

export interface WriteQueueHookOptions<P> {
  /** The app area, lowercase letters, digits and dashes; fixed for the hook's life. */
  readonly name: string;
  /** Sends one entry (a server action keeping `entry.id` as its idempotency key); the latest one is used. */
  readonly send: (entry: PendingWrite<P>) => Promise<WriteSendOutcome>;
  /** Entries kept at most; 100 by default. */
  readonly maxEntries?: number;
  /** The browser parts, the page's own by default; a test hands its own. Read once, with `name`. */
  readonly environment?: Partial<WriteQueueEnvironment>;
}

export interface WriteQueueState<P> extends WriteQueueSnapshot<P> {
  /** Keeps `payload` (a JSON value) on the device and sends it at once when online. */
  readonly enqueue: (payload: P) => EnqueueResult<P>;
  readonly retry: (id: string) => Promise<void>;
  readonly drop: (id: string) => void;
  readonly flush: () => Promise<void>;
}

function getServerSnapshot(): WriteQueueSnapshot<never> {
  return EMPTY_WRITE_QUEUE_SNAPSHOT;
}

/**
 * A queue of writes made offline for one app area: sent on mount and whenever the network returns, one at a time
 * across the tabs, each entry removed only after the server answered. Use one hook per `name` on a page.
 */
export function useWriteQueue<P>(options: WriteQueueHookOptions<P>): WriteQueueState<P> {
  const sendRef = useRef(options.send);
  useEffect(() => {
    sendRef.current = options.send;
  });
  const [queue] = useState(() =>
    createWriteQueue<P>({
      ...options.environment,
      name: options.name,
      maxEntries: options.maxEntries,
      send: (entry) => sendRef.current(entry),
    }),
  );
  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, getServerSnapshot);
  const isOnline = useIsOnline();

  useEffect(() => {
    if (isOnline) void queue.flush();
  }, [isOnline, queue]);

  const enqueue = useCallback(
    (payload: P): EnqueueResult<P> => {
      const result = queue.enqueue(payload);
      if (result.status === "queued") void queue.flush();
      return result;
    },
    [queue],
  );

  return { ...snapshot, enqueue, retry: queue.retry, drop: queue.drop, flush: queue.flush };
}
