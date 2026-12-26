"use client";

import { startTransition, useEffect, useState, useSyncExternalStore } from "react";

// Draws a long list's first rows first. A client component that renders every row pays for all of them twice on a
// screen change: the server sends every row as markup, and a tap in the menu renders and lays out every row before
// the screen appears, although a phone shows about ten. `useFirstRows` answers how many rows to draw now: the first
// `first` on the server, while hydrating and on the first render of a screen opened by a tap, and every row right
// after the first paint (in a transition). Every row is in the document after that, so find-in-page, anchors and
// screen readers see the whole list (this is not windowing).
//
// A screen the owner comes back to (the browser's back or forward) draws every row from its first render: the
// browser restores the scroll position as soon as the screen is there, and a list still missing its lower rows is
// too short for it. Once every row is in, the hook marks the history entry (keeping the router's own state); a
// `popstate` arms the restore and the next tap or key press, which starts any other navigation, disarms it. A tap
// renders the new screen before the router pushes its entry, so the old entry's mark alone cannot tell a tap from a
// return. The server and the hydrating render never read the browser, so there is no hydration mismatch.

const HISTORY_MARK = "sftAllRowsDrawn";
const DEFAULT_FIRST = 20;

export interface FirstRowsOptions {
  /** How many rows to draw before the first paint (default 20: a desk's screen; a phone shows 8 to 10). */
  readonly first?: number;
}

/** How many of a list's `total` rows to draw now: the first `first`, then all of them after the first paint. */
export function useFirstRows(total: number, options?: FirstRowsOptions): number {
  const rowCount = toCount(total);
  const firstCount = Math.min(toCount(options?.first ?? DEFAULT_FIRST), rowCount);
  const isRestored = useSyncExternalStore(subscribeToRestore, isRestoredEntry, getServerRestored);
  const [isComplete, setIsComplete] = useState(false);

  useEffect(() => {
    if (isRestored) {
      setIsComplete(true);
      return;
    }
    startTransition(() => {
      setIsComplete(true);
    });
  }, [isRestored]);

  const isWhole = isRestored || isComplete;

  useEffect(() => {
    if (isWhole) {
      markHistoryEntry();
    }
  }, [isWhole]);

  return isWhole ? rowCount : firstCount;
}

function toCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

// The restore flag lives at module level: the event that sets it (`popstate`) fires before the screen that reads it
// mounts. Listeners are added once, in the capture phase, so they run before the router's own `popstate` handler.

let isRestoreArmed = false;
const restoreListeners = new Set<() => void>();

function setRestoreArmed(value: boolean): void {
  if (isRestoreArmed === value) {
    return;
  }
  isRestoreArmed = value;
  for (const listener of restoreListeners) {
    listener();
  }
}

function subscribeToRestore(listener: () => void): () => void {
  restoreListeners.add(listener);
  return () => {
    restoreListeners.delete(listener);
  };
}

function isRestoredEntry(): boolean {
  return isRestoreArmed && hasHistoryMark();
}

function getServerRestored(): boolean {
  return false;
}

function hasHistoryMark(): boolean {
  const state: unknown = window.history.state;
  return isPlainObject(state) && state[HISTORY_MARK] === true;
}

function markHistoryEntry(): void {
  const state: unknown = window.history.state;
  // A state that is neither empty nor a plain object belongs to someone else, and the mark cannot be added to it.
  if (state !== null && state !== undefined && !isPlainObject(state)) {
    return;
  }
  if (isPlainObject(state) && state[HISTORY_MARK] === true) {
    return;
  }
  window.history.replaceState({ ...state, [HISTORY_MARK]: true }, "");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isDocumentRestored(): boolean {
  const entries = typeof performance.getEntriesByType === "function" ? performance.getEntriesByType("navigation") : [];
  const entry = entries[0];
  return entry !== undefined && "type" in entry && (entry.type === "reload" || entry.type === "back_forward");
}

function listenForRestore(): void {
  if (typeof window === "undefined") {
    return;
  }
  // A whole-document reload or traversal keeps the entry's state, and the browser restores its scroll position too.
  isRestoreArmed = isDocumentRestored();
  const arm = () => {
    setRestoreArmed(true);
  };
  const disarm = () => {
    setRestoreArmed(false);
  };
  window.addEventListener("popstate", arm, { capture: true, passive: true });
  window.addEventListener("pointerdown", disarm, { capture: true, passive: true });
  window.addEventListener("keydown", disarm, { capture: true, passive: true });
}

listenForRestore();
