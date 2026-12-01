/** Where a pull to refresh stands: no pull, a pull short of the threshold, a pull a release would act on, a refresh. */
export type PullPhase = "idle" | "pulling" | "ready" | "refreshing";

/** What the indicator draws: the phase and how far it has moved down, in CSS pixels. */
export interface PullState {
  readonly phase: PullPhase;
  readonly distance: number;
}

/** The distance (after resistance) a release has to pass to refresh. */
export const PULL_THRESHOLD_PX = 72;
/** The longest the indicator moves down, however far the finger goes. */
export const PULL_MAX_PX = 120;
/** How much of the finger's move the indicator follows. */
export const PULL_RESISTANCE = 0.5;
/** The finger's move before the gesture is read as a pull, a scroll or a swipe. */
export const PULL_SLOP_PX = 8;

/** The idle state: no pull shown. */
export const IDLE_PULL: PullState = { phase: "idle", distance: 0 };

/** The indicator's distance for a finger that moved `deltaY` down: the move times the resistance, from 0 to `maxPx`. */
export function getPullDistance(deltaY: number, options: { readonly resistance?: number; readonly maxPx?: number } = {}): number {
  const { resistance = PULL_RESISTANCE, maxPx = PULL_MAX_PX } = options;
  return Math.min(Math.max(deltaY * resistance, 0), maxPx);
}

/** The phase of a pull at `distance`: `ready` from the threshold on, `pulling` below it. */
export function getPullPhase(distance: number, thresholdPx: number = PULL_THRESHOLD_PX): "pulling" | "ready" {
  return distance >= thresholdPx ? "ready" : "pulling";
}

/** The parts of `document` `isPullBlocked` reads. */
export interface PullDocument {
  readonly body: { readonly hasAttribute: (name: string) => boolean } | null;
}

interface PullElement {
  readonly scrollTop: number;
  readonly parentElement: PullElement | null;
  readonly closest: (selector: string) => unknown;
}

// A dialog (or anything an app marks off) keeps its own gestures.
const BLOCKING_SELECTOR = '[role="dialog"],[role="alertdialog"],[data-pull-to-refresh="off"]';

function isPullElement(target: unknown): target is PullElement {
  return typeof target === "object" && target !== null && "closest" in target && "scrollTop" in target;
}

/**
 * Whether a touch on `target` must not start a pull: the page is scroll-locked (an open dialog or menu,
 * `data-scroll-locked` on the body), the touch is inside a dialog or a `data-pull-to-refresh="off"` part, or one of its
 * containers is scrolled away from its top (the finger should scroll that container back first).
 */
export function isPullBlocked(target: EventTarget | null, doc: PullDocument = document): boolean {
  if (doc.body?.hasAttribute("data-scroll-locked") === true) return true;
  if (!isPullElement(target)) return false;
  if (target.closest(BLOCKING_SELECTOR) !== null) return true;
  for (let element: PullElement | null = target; element !== null; element = element.parentElement) {
    if (element.scrollTop > 0) return true;
  }
  return false;
}

/** One touch point, as `TouchEvent.touches` lists it. */
export interface PullTouch {
  readonly clientX: number;
  readonly clientY: number;
}

/** The parts of a `TouchEvent` the controller reads. */
export interface PullTouchEvent {
  readonly target: EventTarget | null;
  readonly touches: ArrayLike<PullTouch>;
  readonly cancelable: boolean;
  readonly preventDefault: () => void;
}

/** Where the controller listens: `window` by default. */
export interface PullEventTarget {
  addEventListener(type: string, listener: (event: PullTouchEvent) => void, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: (event: PullTouchEvent) => void, options?: EventListenerOptions): void;
}

export interface WatchPullToRefreshOptions {
  /** Called with every change of the phase or the distance. */
  readonly onChange: (state: PullState) => void;
  /** The refresh: `location.reload()` for a whole page; a promise keeps the spinner until it settles. */
  readonly onRefresh: () => void | Promise<void>;
  /** Told about a refresh that failed; the indicator goes back to idle. `console.error` by default. */
  readonly onError?: (error: unknown) => void;
  readonly thresholdPx?: number;
  readonly maxPx?: number;
  readonly resistance?: number;
  /** `window` by default. */
  readonly target?: PullEventTarget;
  /** How far the page is scrolled: `window.scrollY` by default. */
  readonly getScrollTop?: () => number;
  /** Whether a touch on its target must not start a pull: `isPullBlocked` by default. */
  readonly isBlocked?: (target: EventTarget | null) => boolean;
}

interface Gesture {
  readonly startX: number;
  readonly startY: number;
  isPull: boolean;
}

function readPageScrollTop(): number {
  return window.scrollY;
}

function reportRefreshError(error: unknown): void {
  console.error("@softure-ai/pwa: the pull to refresh failed; the page stays as it was", error);
}

/**
 * Turns a one-finger pull down from the top of the page into a refresh. A touch starts a gesture only at the top of
 * the page and outside a blocked part (`isBlocked`); after `PULL_SLOP_PX` a move up or sideways gives the gesture back
 * to the page, a move down becomes a pull: the page's own overscroll is stopped (`preventDefault`) and `onChange`
 * reports the distance and whether a release would refresh. Releasing past the threshold calls `onRefresh`, holding
 * the indicator at the threshold until it settles; any other end goes back to idle. Returns the function that stops
 * listening.
 */
export function watchPullToRefresh(options: WatchPullToRefreshOptions): () => void {
  const {
    onChange,
    onRefresh,
    onError = reportRefreshError,
    thresholdPx = PULL_THRESHOLD_PX,
    maxPx = PULL_MAX_PX,
    resistance = PULL_RESISTANCE,
    target = window,
    getScrollTop = readPageScrollTop,
    isBlocked = isPullBlocked,
  } = options;
  let gesture: Gesture | null = null;
  let state: PullState = IDLE_PULL;
  let isStopped = false;

  const update = (next: PullState): void => {
    if (isStopped || (next.phase === state.phase && next.distance === state.distance)) return;
    state = next;
    onChange(next);
  };

  const refresh = async (): Promise<void> => {
    update({ phase: "refreshing", distance: thresholdPx });
    try {
      await onRefresh();
    } catch (error) {
      onError(error);
    }
    update(IDLE_PULL);
  };

  const onTouchStart = (event: PullTouchEvent): void => {
    gesture = null;
    if (state.phase === "refreshing" || event.touches.length !== 1) return;
    if (getScrollTop() > 0 || isBlocked(event.target)) return;
    const touch = event.touches[0] as PullTouch; // length checked above
    gesture = { startX: touch.clientX, startY: touch.clientY, isPull: false };
  };

  const onTouchMove = (event: PullTouchEvent): void => {
    if (gesture === null) return;
    if (event.touches.length !== 1) {
      gesture = null;
      update(IDLE_PULL);
      return;
    }
    const touch = event.touches[0] as PullTouch; // length checked above
    const deltaX = touch.clientX - gesture.startX;
    const deltaY = touch.clientY - gesture.startY;
    if (!gesture.isPull) {
      if (Math.abs(deltaX) < PULL_SLOP_PX && Math.abs(deltaY) < PULL_SLOP_PX) return;
      if (deltaY <= 0 || Math.abs(deltaX) >= Math.abs(deltaY)) {
        gesture = null;
        return;
      }
      gesture.isPull = true;
    }
    if (event.cancelable) event.preventDefault();
    const distance = getPullDistance(deltaY, { resistance, maxPx });
    update({ phase: getPullPhase(distance, thresholdPx), distance });
  };

  const onTouchEnd = (): void => {
    if (gesture === null) return;
    gesture = null;
    if (state.phase === "ready") {
      void refresh();
      return;
    }
    update(IDLE_PULL);
  };

  const onTouchCancel = (): void => {
    if (gesture === null) return;
    gesture = null;
    update(IDLE_PULL);
  };

  target.addEventListener("touchstart", onTouchStart, { passive: true });
  target.addEventListener("touchmove", onTouchMove, { passive: false });
  target.addEventListener("touchend", onTouchEnd, { passive: true });
  target.addEventListener("touchcancel", onTouchCancel, { passive: true });
  return () => {
    isStopped = true;
    target.removeEventListener("touchstart", onTouchStart);
    target.removeEventListener("touchmove", onTouchMove);
    target.removeEventListener("touchend", onTouchEnd);
    target.removeEventListener("touchcancel", onTouchCancel);
  };
}
