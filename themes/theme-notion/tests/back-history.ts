import type { BackLayersEnvironment } from "../src/lib/back-layers.js";

// A session history like the browser's: `go()` moves later, in a task of its own, and then fires `popstate`.
export interface FakeHistory extends BackLayersEnvironment {
  readonly entries: unknown[];
  readonly index: () => number;
  readonly goCalls: number[];
  // The user's own back gesture (or a jump of several entries from the back button's menu): moves and fires `popstate`.
  readonly userBack: (steps?: number) => Promise<void>;
  // A router's navigation: a new entry the windows did not push.
  readonly navigate: (state: unknown) => void;
}

export function createFakeHistory(initialState: unknown = { router: "page" }): FakeHistory {
  const entries: unknown[] = [initialState];
  let index = 0;
  const goCalls: number[] = [];
  const listeners: Array<(event: { readonly state: unknown }) => void> = [];

  function moveBy(delta: number): void {
    index = Math.min(Math.max(index + delta, 0), entries.length - 1);
    const state = entries[index];
    for (const listener of listeners) listener({ state });
  }

  function push(state: unknown): void {
    entries.splice(index + 1);
    entries.push(state);
    index = entries.length - 1;
  }

  return {
    entries,
    index: () => index,
    goCalls,
    history: {
      get state() {
        return entries[index];
      },
      pushState: (state: unknown) => push(state),
      go: (delta = 0) => {
        goCalls.push(delta);
        setTimeout(() => moveBy(delta), 0);
      },
    },
    onPopState: (listener) => {
      listeners.push(listener);
    },
    userBack: (steps = 1) =>
      new Promise((resolve) => {
        setTimeout(() => {
          moveBy(-steps);
          resolve();
        }, 0);
      }),
    navigate: (state: unknown) => push(state),
  };
}

// Lets every queued `go()` and its `popstate` run.
export async function settleHistory(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}
