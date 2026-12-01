"use client";

import { useEffect, useRef, useState } from "react";

import { isInstalledApp } from "./device.js";
import { IDLE_PULL, PULL_THRESHOLD_PX, watchPullToRefresh, type PullState, type WatchPullToRefreshOptions } from "./pull-to-refresh.js";

export type PullToRefreshOptions = Partial<Omit<WatchPullToRefreshOptions, "onChange">> & {
  /**
   * Whether the gesture listens. By default only in the installed app (`isInstalledApp()`), where the browser has no
   * pull to refresh of its own; a browser tab keeps the browser's gesture.
   */
  readonly isEnabled?: boolean;
};

export interface PullToRefresh extends PullState {
  /** The distance a release has to pass, for the indicator (`PullToRefresh` in `@softure-ai/theme-notion`). */
  readonly thresholdPx: number;
}

function reloadPage(): void {
  window.location.reload();
}

/**
 * A pull down from the top of the page refreshes it (`location.reload()` unless `onRefresh` says otherwise). Mount it
 * once, near the root, and hand the state to the theme's indicator:
 * `<PullToRefresh {...usePullToRefresh()} {...messages.pullToRefresh} />`. The options are read on mount, except
 * `isEnabled`; the server and the first render report idle.
 */
export function usePullToRefresh(options: PullToRefreshOptions = {}): PullToRefresh {
  const [state, setState] = useState<PullState>(IDLE_PULL);
  const initialOptions = useRef(options);
  const { isEnabled } = options;
  const thresholdPx = options.thresholdPx ?? PULL_THRESHOLD_PX;

  useEffect(() => {
    if (!(isEnabled ?? isInstalledApp())) return;
    const { onRefresh = reloadPage, ...rest } = initialOptions.current;
    const stop = watchPullToRefresh({ ...rest, onRefresh, onChange: setState });
    return () => {
      stop();
      setState(IDLE_PULL);
    };
  }, [isEnabled]);

  return { ...state, thresholdPx };
}
