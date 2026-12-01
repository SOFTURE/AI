// @vitest-environment happy-dom
import {
  getPullDistance,
  getPullPhase,
  IDLE_PULL,
  isPullBlocked,
  PULL_MAX_PX,
  PULL_THRESHOLD_PX,
  usePullToRefresh,
  watchPullToRefresh,
  type PullEventTarget,
  type PullState,
  type PullToRefresh,
  type PullTouchEvent,
  type WatchPullToRefreshOptions,
} from "@softure-ai/pwa/react";
import { act, cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

type Listener = (event: PullTouchEvent) => void;

class FakeTouchTarget implements PullEventTarget {
  readonly listeners = new Map<string, { listener: Listener; options?: AddEventListenerOptions }>();

  addEventListener(type: string, listener: Listener, options?: AddEventListenerOptions): void {
    this.listeners.set(type, { listener, options });
  }

  removeEventListener(type: string, listener: Listener): void {
    if (this.listeners.get(type)?.listener === listener) this.listeners.delete(type);
  }

  /** Dispatches one event; returns whether the page's default was prevented. */
  fire(type: string, touches: readonly (readonly [number, number])[], options: { target?: EventTarget | null; cancelable?: boolean } = {}): boolean {
    let isPrevented = false;
    this.listeners.get(type)?.listener({
      target: options.target ?? null,
      touches: touches.map(([clientX, clientY]) => ({ clientX, clientY })),
      cancelable: options.cancelable ?? true,
      preventDefault: () => {
        isPrevented = true;
      },
    });
    return isPrevented;
  }
}

function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function watch(overrides: Partial<WatchPullToRefreshOptions> = {}) {
  const target = new FakeTouchTarget();
  const states: PullState[] = [];
  const onRefresh = vi.fn<() => void | Promise<void>>();
  const onError = vi.fn<(error: unknown) => void>();
  const stop = watchPullToRefresh({
    target,
    onChange: (state) => states.push(state),
    onRefresh,
    onError,
    getScrollTop: () => 0,
    isBlocked: () => false,
    ...overrides,
  });
  return { target, states, onRefresh, onError, stop };
}

/** A one-finger pull from y=100 down to y=100+deltaY, in two moves. */
function pull(target: FakeTouchTarget, deltaY: number, deltaX = 0): void {
  target.fire("touchstart", [[50, 100]]);
  target.fire("touchmove", [[50 + deltaX / 2, 100 + deltaY / 2]]);
  target.fire("touchmove", [[50 + deltaX, 100 + deltaY]]);
}

describe("getPullDistance", () => {
  it("follows half the finger's move by default", () => {
    expect(getPullDistance(100)).toBe(50);
  });

  it("is never negative and never passes the cap", () => {
    expect(getPullDistance(-40)).toBe(0);
    expect(getPullDistance(1000)).toBe(PULL_MAX_PX);
    expect(getPullDistance(100, { resistance: 1, maxPx: 80 })).toBe(80);
    expect(getPullDistance(30, { resistance: 1 })).toBe(30);
  });
});

describe("getPullPhase", () => {
  it("is ready from the threshold on and pulling below it", () => {
    expect(getPullPhase(PULL_THRESHOLD_PX - 1)).toBe("pulling");
    expect(getPullPhase(PULL_THRESHOLD_PX)).toBe("ready");
    expect(getPullPhase(40, 40)).toBe("ready");
  });
});

describe("isPullBlocked", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.body.removeAttribute("data-scroll-locked");
  });

  it("lets a touch on the page start a pull", () => {
    document.body.innerHTML = '<main><p id="text">Hi</p></main>';

    expect(isPullBlocked(document.getElementById("text"))).toBe(false);
  });

  it("blocks a touch while the page is scroll-locked", () => {
    document.body.innerHTML = '<p id="text">Hi</p>';
    document.body.setAttribute("data-scroll-locked", "1");

    expect(isPullBlocked(document.getElementById("text"))).toBe(true);
  });

  it("blocks a touch inside a dialog, an alert dialog or a part marked off", () => {
    document.body.innerHTML =
      '<div role="dialog"><p id="a">A</p></div><div role="alertdialog"><p id="b">B</p></div><section data-pull-to-refresh="off"><p id="c">C</p></section>';

    expect(isPullBlocked(document.getElementById("a"))).toBe(true);
    expect(isPullBlocked(document.getElementById("b"))).toBe(true);
    expect(isPullBlocked(document.getElementById("c"))).toBe(true);
  });

  it("blocks a touch inside a container scrolled away from its top, not one at its top", () => {
    document.body.innerHTML = '<div id="list"><p id="row">Row</p></div>';
    const list = document.getElementById("list") as HTMLElement;
    const row = document.getElementById("row");

    expect(isPullBlocked(row)).toBe(false);
    Object.defineProperty(list, "scrollTop", { configurable: true, value: 30 });
    expect(isPullBlocked(row)).toBe(true);
  });

  it("lets a target that is not an element through, and reads no body when there is none", () => {
    expect(isPullBlocked(null)).toBe(false);
    expect(isPullBlocked(window)).toBe(false);
    expect(isPullBlocked(null, { body: null })).toBe(false);
  });
});

describe("watchPullToRefresh", () => {
  it("listens passively except to touchmove, which must be able to stop the page's overscroll", () => {
    const { target } = watch();

    expect([...target.listeners.keys()]).toEqual(["touchstart", "touchmove", "touchend", "touchcancel"]);
    expect(target.listeners.get("touchstart")?.options).toEqual({ passive: true });
    expect(target.listeners.get("touchmove")?.options).toEqual({ passive: false });
    expect(target.listeners.get("touchend")?.options).toEqual({ passive: true });
    expect(target.listeners.get("touchcancel")?.options).toEqual({ passive: true });
  });

  it("reports a pull below the threshold and goes back to idle on release without refreshing", () => {
    const { target, states, onRefresh } = watch();

    pull(target, 100);
    target.fire("touchend", []);

    expect(states).toEqual([
      { phase: "pulling", distance: 25 },
      { phase: "pulling", distance: 50 },
      IDLE_PULL,
    ]);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("refreshes on a release past the threshold, holding the indicator at the threshold until it settles", async () => {
    let settle: () => void = () => undefined;
    const { target, states, onRefresh } = watch();
    onRefresh.mockImplementation(() => new Promise<void>((resolve) => (settle = resolve)));

    pull(target, 200);
    target.fire("touchend", []);

    expect(states).toEqual([
      { phase: "pulling", distance: 50 },
      { phase: "ready", distance: 100 },
      { phase: "refreshing", distance: PULL_THRESHOLD_PX },
    ]);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    settle();
    await flushPromises();
    expect(states.at(-1)).toEqual(IDLE_PULL);
  });

  it("caps the distance however far the finger goes", () => {
    const { target, states } = watch();

    pull(target, 1000);

    expect(states.at(-1)).toEqual({ phase: "ready", distance: PULL_MAX_PX });
  });

  it("stops the page's overscroll only once the move is a pull, and only when the event can be cancelled", () => {
    const { target } = watch();

    target.fire("touchstart", [[50, 100]]);
    expect(target.fire("touchmove", [[50, 104]])).toBe(false);
    expect(target.fire("touchmove", [[50, 140]])).toBe(true);
    expect(target.fire("touchmove", [[50, 150]], { cancelable: false })).toBe(false);
  });

  it("gives an upward move back to the page", () => {
    const { target, states } = watch();

    target.fire("touchstart", [[50, 100]]);
    expect(target.fire("touchmove", [[50, 60]])).toBe(false);
    expect(target.fire("touchmove", [[50, 200]])).toBe(false);
    target.fire("touchend", []);

    expect(states).toEqual([]);
  });

  it("gives a sideways swipe back to the page, a diagonal one too", () => {
    const { target, states } = watch();

    pull(target, 40, 80);
    target.fire("touchstart", [[50, 100]]);
    target.fire("touchmove", [[70, 120]]);

    expect(states).toEqual([]);
  });

  it("starts no pull when the page is scrolled down or the touch is blocked", () => {
    const scrolled = watch({ getScrollTop: () => 10 });
    pull(scrolled.target, 200);
    const blocked = watch({ isBlocked: () => true });
    pull(blocked.target, 200);

    expect(scrolled.states).toEqual([]);
    expect(blocked.states).toEqual([]);
  });

  it("ignores a gesture of two fingers, and drops a pull when a second finger lands", () => {
    const { target, states } = watch();

    target.fire("touchstart", [
      [50, 100],
      [80, 100],
    ]);
    target.fire("touchmove", [[50, 200]]);
    expect(states).toEqual([]);

    pull(target, 100);
    target.fire("touchmove", [
      [50, 200],
      [80, 200],
    ]);
    target.fire("touchmove", [[50, 300]]);
    target.fire("touchend", []);

    expect(states.at(-1)).toEqual(IDLE_PULL);
    expect(states.filter((state) => state.phase === "idle")).toHaveLength(1);
  });

  it("goes back to idle on touchcancel, even past the threshold", () => {
    const { target, states, onRefresh } = watch();

    pull(target, 200);
    target.fire("touchcancel", []);
    target.fire("touchcancel", []);

    expect(states.at(-1)).toEqual(IDLE_PULL);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("ignores an end with no gesture", () => {
    const { target, states } = watch();

    target.fire("touchend", []);

    expect(states).toEqual([]);
  });

  it("starts no second pull while refreshing", () => {
    const { target, states, onRefresh } = watch();
    onRefresh.mockImplementation(() => new Promise<void>(() => undefined));

    pull(target, 200);
    target.fire("touchend", []);
    const count = states.length;
    pull(target, 200);
    target.fire("touchend", []);

    expect(states).toHaveLength(count);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("reports a failed refresh and goes back to idle", async () => {
    const { target, states, onError, onRefresh } = watch();
    const failure = new Error("offline");
    onRefresh.mockRejectedValue(failure);

    pull(target, 200);
    target.fire("touchend", []);
    await flushPromises();

    expect(onError).toHaveBeenCalledWith(failure);
    expect(states.at(-1)).toEqual(IDLE_PULL);
  });

  it("logs a failed refresh by default", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const target = new FakeTouchTarget();
    const failure = new Error("offline");
    watchPullToRefresh({ target, onChange: () => undefined, onRefresh: () => Promise.reject(failure), getScrollTop: () => 0, isBlocked: () => false });

    pull(target, 200);
    target.fire("touchend", []);
    await flushPromises();

    expect(consoleError).toHaveBeenCalledWith("@softure-ai/pwa: the pull to refresh failed; the page stays as it was", failure);
    consoleError.mockRestore();
  });

  it("honours its threshold, cap and resistance", () => {
    const { target, states } = watch({ thresholdPx: 30, maxPx: 60, resistance: 1 });

    pull(target, 40);
    pull(target, 100);

    expect(states).toEqual([
      { phase: "pulling", distance: 20 },
      { phase: "ready", distance: 40 },
      { phase: "ready", distance: 50 },
      { phase: "ready", distance: 60 },
    ]);
  });

  it("stops listening and reporting once stopped", async () => {
    const { target, states, onRefresh, stop } = watch();
    let settle: () => void = () => undefined;
    onRefresh.mockImplementation(() => new Promise<void>((resolve) => (settle = resolve)));

    pull(target, 200);
    target.fire("touchend", []);
    const count = states.length;
    stop();
    settle();
    await flushPromises();

    expect(target.listeners.size).toBe(0);
    expect(states).toHaveLength(count);
  });

  it("listens on the window and reads the window's scroll by default", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");

    const stop = watchPullToRefresh({ onChange: () => undefined, onRefresh: () => undefined });
    stop();

    expect(add.mock.calls.map(([type]) => type)).toEqual(["touchstart", "touchmove", "touchend", "touchcancel"]);
    expect(remove.mock.calls.map(([type]) => type)).toEqual(["touchstart", "touchmove", "touchend", "touchcancel"]);
    add.mockRestore();
    remove.mockRestore();
  });

  it("reads window.scrollY and isPullBlocked by default", () => {
    document.body.innerHTML = '<p id="text">Hi</p>';
    const states: PullState[] = [];
    const add = vi.spyOn(window, "addEventListener");
    const stop = watchPullToRefresh({ onChange: (state) => states.push(state), onRefresh: () => undefined });
    const listener = (type: string) => add.mock.calls.find(([name]) => name === type)?.[1] as unknown as Listener;
    const event = (y: number): PullTouchEvent => ({ target: document.getElementById("text"), touches: [{ clientX: 0, clientY: y }], cancelable: true, preventDefault: () => undefined });

    listener("touchstart")(event(0));
    listener("touchmove")(event(60));
    expect(states).toEqual([{ phase: "pulling", distance: 30 }]);

    Object.defineProperty(window, "scrollY", { configurable: true, value: 20 });
    listener("touchstart")(event(0));
    listener("touchmove")(event(60));
    expect(states).toHaveLength(1);

    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
    stop();
    add.mockRestore();
    document.body.innerHTML = "";
  });
});

describe("usePullToRefresh", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function probe(options: Parameters<typeof usePullToRefresh>[0]) {
    const seen: PullToRefresh[] = [];
    function Probe(props: { options: Parameters<typeof usePullToRefresh>[0] }) {
      seen.push(usePullToRefresh(props.options));
      return null;
    }
    const result = render(<Probe options={options} />);
    return { seen, rerender: (next: Parameters<typeof usePullToRefresh>[0]) => result.rerender(<Probe options={next} />) };
  }

  function standalone(isInstalled: boolean): void {
    vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({ matches: isInstalled && query === "(display-mode: standalone)" }) as MediaQueryList);
  }

  function touchListener(spy: { readonly mock: { readonly calls: readonly unknown[][] } }, type: string): Listener {
    const calls = spy.mock.calls.filter(([name]) => name === type);
    return calls.at(-1)?.[1] as Listener;
  }

  function event(y: number): PullTouchEvent {
    return { target: null, touches: [{ clientX: 0, clientY: y }], cancelable: true, preventDefault: () => undefined };
  }

  it("renders idle on the server", () => {
    function Probe() {
      const state = usePullToRefresh();
      return <p>{`${state.phase} ${state.distance} ${state.thresholdPx}`}</p>;
    }

    expect(renderToString(<Probe />)).toBe(`<p>idle 0 ${PULL_THRESHOLD_PX}</p>`);
  });

  it("does not listen in a browser tab by default", () => {
    standalone(false);
    const add = vi.spyOn(window, "addEventListener");

    probe({});

    expect(add.mock.calls.some(([type]) => type === "touchstart")).toBe(false);
  });

  it("listens in the installed app and reports the pull", () => {
    standalone(true);
    const add = vi.spyOn(window, "addEventListener");
    const { seen } = probe({ thresholdPx: 40 });

    act(() => {
      touchListener(add, "touchstart")(event(0));
      touchListener(add, "touchmove")(event(100));
    });

    expect(seen.at(-1)).toEqual({ phase: "ready", distance: 50, thresholdPx: 40 });
  });

  it("reloads the page on a release past the threshold by default", () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload });
    const add = vi.spyOn(window, "addEventListener");
    probe({ isEnabled: true });

    act(() => {
      touchListener(add, "touchstart")(event(0));
      touchListener(add, "touchmove")(event(300));
      touchListener(add, "touchend")(event(300));
    });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("calls the app's onRefresh instead, and stops listening and goes idle when switched off", async () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { seen, rerender } = probe({ isEnabled: true, onRefresh });

    act(() => {
      touchListener(add, "touchstart")(event(0));
      touchListener(add, "touchmove")(event(60));
    });
    expect(seen.at(-1)?.phase).toBe("pulling");

    rerender({ isEnabled: false, onRefresh });
    expect(remove.mock.calls.map(([type]) => type)).toEqual(["touchstart", "touchmove", "touchend", "touchcancel"]);
    expect(seen.at(-1)).toEqual({ phase: "idle", distance: 0, thresholdPx: PULL_THRESHOLD_PX });

    rerender({ isEnabled: true, onRefresh });
    await act(async () => {
      touchListener(add, "touchstart")(event(0));
      touchListener(add, "touchmove")(event(300));
      touchListener(add, "touchend")(event(300));
      await flushPromises();
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)?.phase).toBe("idle");
  });
});
