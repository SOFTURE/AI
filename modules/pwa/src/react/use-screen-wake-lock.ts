"use client";

import { useEffect, useState } from "react";
import { holdScreenWakeLock, type ScreenWakeLockEnvironment } from "./screen-wake-lock.js";

export interface ScreenWakeLockState {
  /** Whether the screen is held awake now. */
  readonly isHeld: boolean;
}

function getPageEnvironment(): ScreenWakeLockEnvironment {
  return { navigator, document };
}

/**
 * Keeps the screen on while `isActive` (an upload running, a recording): asks again whenever the page is shown and lets
 * the screen lock as usual once `isActive` turns false or the component unmounts. `environment` is the page's own by
 * default; a test hands its own.
 */
export function useScreenWakeLock(isActive: boolean, environment?: ScreenWakeLockEnvironment): ScreenWakeLockState {
  const [isHeld, setIsHeld] = useState(false);
  useEffect(() => {
    if (!isActive) return;
    const hold = holdScreenWakeLock(environment ?? getPageEnvironment(), { onChange: setIsHeld });
    return () => {
      hold.stop();
      setIsHeld(false);
    };
  }, [isActive, environment]);
  return { isHeld };
}
