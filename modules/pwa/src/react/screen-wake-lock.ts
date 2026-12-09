// Keeps the screen on while a long task runs (an upload of large files from a phone): the Screen Wake Lock API, asked
// again each time the page is shown, because the browser releases the lock whenever the page is hidden. A browser
// without the API, or one that refuses the request (low battery, a page not shown), simply lets the screen lock as
// usual. It cannot keep a page running with the screen off: no browser API does that for an installed web app on iOS.

/** The part of `WakeLockSentinel` the hold uses. */
export interface ScreenWakeLockSentinel {
  readonly released: boolean;
  release(): Promise<void>;
}

/** The part of `WakeLock` the hold uses. */
export interface ScreenWakeLock {
  request(type: "screen"): Promise<ScreenWakeLockSentinel>;
}

/** The browser parts the hold uses; the page's own by default. */
export interface ScreenWakeLockEnvironment {
  readonly navigator: { readonly wakeLock?: ScreenWakeLock };
  readonly document: {
    readonly visibilityState: DocumentVisibilityState;
    addEventListener(type: "visibilitychange", listener: () => void): void;
    removeEventListener(type: "visibilitychange", listener: () => void): void;
  };
}

export interface ScreenWakeLockHold {
  /** Whether the browser has the Screen Wake Lock API at all. */
  readonly isSupported: boolean;
  /** Lets the screen lock again and stops asking; calling it twice is harmless. */
  readonly stop: () => void;
}

export interface HoldScreenWakeLockOptions {
  /** Called with `true` when the lock is held and `false` when it is let go or lost. */
  readonly onChange?: (isHeld: boolean) => void;
}

/** Whether the browser has the Screen Wake Lock API. */
export function isScreenWakeLockSupported(environment: Pick<ScreenWakeLockEnvironment, "navigator">): boolean {
  return environment.navigator.wakeLock !== undefined;
}

/**
 * Holds the screen awake until `stop()`: asks for the lock now when the page is shown, and again whenever it is shown
 * after being hidden. A refused request is not an error the app has to handle; it is reported on the console.
 */
export function holdScreenWakeLock(environment: ScreenWakeLockEnvironment, options: HoldScreenWakeLockOptions = {}): ScreenWakeLockHold {
  const wakeLock = environment.navigator.wakeLock;
  if (wakeLock === undefined) return { isSupported: false, stop: () => undefined };
  let sentinel: ScreenWakeLockSentinel | null = null;
  let isStopped = false;
  let isRequesting = false;

  function release(held: ScreenWakeLockSentinel): void {
    // A release that fails leaves nothing for the app to do: the browser drops the lock with the page anyway.
    held.release().catch((error: unknown) => console.warn("@softure-ai/pwa: releasing the screen wake lock failed", error));
  }

  async function request(): Promise<void> {
    if (isStopped || isRequesting || environment.document.visibilityState !== "visible") return;
    if (sentinel !== null && !sentinel.released) return;
    isRequesting = true;
    try {
      const granted = await (wakeLock as ScreenWakeLock).request("screen");
      if (isStopped) {
        release(granted);
        return;
      }
      sentinel = granted;
      options.onChange?.(true);
    } catch (error) {
      console.warn("@softure-ai/pwa: the screen wake lock was refused; the screen may lock as usual", error);
    } finally {
      isRequesting = false;
    }
  }

  function onVisibilityChange(): void {
    if (environment.document.visibilityState === "visible") {
      void request();
      return;
    }
    // The browser has already let the lock go with the hidden page.
    if (sentinel !== null) options.onChange?.(false);
    sentinel = null;
  }

  environment.document.addEventListener("visibilitychange", onVisibilityChange);
  void request();

  return {
    isSupported: true,
    stop: () => {
      if (isStopped) return;
      isStopped = true;
      environment.document.removeEventListener("visibilitychange", onVisibilityChange);
      if (sentinel === null) return;
      if (!sentinel.released) release(sentinel);
      sentinel = null;
      options.onChange?.(false);
    },
  };
}
