// @vitest-environment happy-dom
import { usePullToRefresh, useTransitionRefresh, type PullToRefresh } from "@softure-ai/pwa/react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Suspense, use, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function defer<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/** Runs a step in an awaited act scope: a transition that suspends inside it is retried when its data settles. */
async function inAct(step: () => void): Promise<void> {
  await act(async () => {
    step();
    await Promise.resolve();
  });
}

/** Settles a promise inside React's act scope, so the transition it suspended retries and commits. */
async function settle(resolve: () => void): Promise<void> {
  await act(async () => {
    resolve();
    await new Promise((done) => setTimeout(done, 350));
  });
}

/** A promise `use()` reads at once, as a router's cached payload is: no suspense on the first render. */
function fulfilled(value: string): Promise<string> {
  return Object.assign(Promise.resolve(value), { status: "fulfilled", value });
}

/** Settles React's queued work, past React's throttle of revealed Suspense content (300 ms). */
async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((settle) => setTimeout(settle, 350));
  });
}

/** Tracks whether a promise has settled, without awaiting it. */
function track(promise: Promise<void>): { readonly isSettled: () => boolean; readonly error: () => unknown } {
  let isSettled = false;
  let failure: unknown;
  promise.then(
    () => {
      isSettled = true;
    },
    (error: unknown) => {
      isSettled = true;
      failure = error;
    },
  );
  return { isSettled: () => isSettled, error: () => failure };
}

function Data({ source }: { source: Promise<string> }) {
  return <p data-testid="data">{use(source)}</p>;
}

/** A page whose data comes from a promise; `refresh` swaps in a new one, as a router refresh swaps the payload. */
function setUpPage(): { readonly refresh: () => Promise<void>; readonly next: Deferred<string>; readonly calls: () => number } {
  const first = fulfilled("old data");
  const next = defer<string>();
  let refreshFn: () => Promise<void> = () => Promise.resolve();
  let calls = 0;
  function Page() {
    const [source, setSource] = useState(first);
    refreshFn = useTransitionRefresh(() => {
      calls += 1;
      setSource(next.promise);
    });
    return (
      <Suspense fallback={<p data-testid="data">full-page loader</p>}>
        <Data source={source} />
      </Suspense>
    );
  }
  render(<Page />);
  return { refresh: () => refreshFn(), next, calls: () => calls };
}

describe("useTransitionRefresh", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("keeps the old data on screen and stays pending until the refreshed data has committed", async () => {
    const page = setUpPage();
    await flush();
    expect(screen.getByTestId("data").textContent).toBe("old data");

    let refreshing = track(Promise.resolve());
    await inAct(() => {
      refreshing = track(page.refresh());
    });
    await flush();
    expect(page.calls()).toBe(1);
    expect(refreshing.isSettled()).toBe(false);
    expect(screen.getByTestId("data").textContent).toBe("old data");

    await settle(() => {

      page.next.resolve("new data");

    });
    expect(screen.getByTestId("data").textContent).toBe("new data");
    expect(refreshing.isSettled()).toBe(true);
    expect(refreshing.error()).toBeUndefined();
  });

  it("resolves a refresh that changes nothing once its transition is done", async () => {
    let refreshFn: () => Promise<void> = () => Promise.resolve();
    const refresh = vi.fn();
    function Probe() {
      refreshFn = useTransitionRefresh(refresh);
      return null;
    }
    render(<Probe />);
    let done = track(Promise.resolve());
    await inAct(() => {
      done = track(refreshFn());
    });
    await flush();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(done.isSettled()).toBe(true);
    expect(done.error()).toBeUndefined();
  });

  it("rejects with the error a refresh throws, so the caller's error handler sees it", async () => {
    const failure = new Error("refresh of /reels failed");
    let refreshFn: () => Promise<void> = () => Promise.resolve();
    function Probe() {
      refreshFn = useTransitionRefresh(() => {
        throw failure;
      });
      return null;
    }
    render(<Probe />);
    let done = track(Promise.resolve());
    await inAct(() => {
      done = track(refreshFn());
    });
    await flush();
    expect(done.isSettled()).toBe(true);
    expect(done.error()).toBe(failure);
  });

  it("rejects with an Error naming the thrown value when a refresh throws something that is not an Error", async () => {
    let refreshFn: () => Promise<void> = () => Promise.resolve();
    function Probe() {
      refreshFn = useTransitionRefresh(() => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- the case under test: a refresh that throws a string
        throw "offline";
      });
      return null;
    }
    render(<Probe />);
    let done = track(Promise.resolve());
    await inAct(() => {
      done = track(refreshFn());
    });
    await flush();
    expect(done.error()).toEqual(new Error("refresh failed: offline"));
  });

  it("resolves two refreshes started one after the other", async () => {
    const page = setUpPage();
    await flush();
    let first = track(Promise.resolve());
    let second = track(Promise.resolve());
    await inAct(() => {
      first = track(page.refresh());
      second = track(page.refresh());
    });
    await flush();
    expect(page.calls()).toBe(2);
    expect([first.isSettled(), second.isSettled()]).toEqual([false, false]);
    await settle(() => {
      page.next.resolve("new data");
    });
    expect([first.isSettled(), second.isSettled()]).toEqual([true, true]);
  });

  it("returns the same callback on every render and calls the latest refresh", async () => {
    const callbacks: (() => Promise<void>)[] = [];
    function Probe({ refresh }: { refresh: () => void }) {
      callbacks.push(useTransitionRefresh(refresh));
      return null;
    }
    const firstRefresh = vi.fn();
    const latestRefresh = vi.fn();
    const view = render(<Probe refresh={firstRefresh} />);
    view.rerender(<Probe refresh={latestRefresh} />);
    expect(callbacks.length).toBeGreaterThanOrEqual(2);
    expect(new Set(callbacks).size).toBe(1);
    await inAct(() => {
      void callbacks[0]?.();
    });
    await flush();
    expect(firstRefresh).not.toHaveBeenCalled();
    expect(latestRefresh).toHaveBeenCalledTimes(1);
  });

  it("resolves a refresh still pending when the page unmounts", async () => {
    const next = defer<string>();
    let refreshFn: () => Promise<void> = () => Promise.resolve();
    function Page() {
      const [source, setSource] = useState(() => fulfilled("old data"));
      refreshFn = useTransitionRefresh(() => setSource(next.promise));
      return (
        <Suspense fallback={null}>
          <Data source={source} />
        </Suspense>
      );
    }
    const view = render(<Page />);
    await flush();
    let done = track(Promise.resolve());
    await inAct(() => {
      done = track(refreshFn());
    });
    await flush();
    expect(done.isSettled()).toBe(false);
    view.unmount();
    await flush();
    expect(done.isSettled()).toBe(true);
  });
});

describe("usePullToRefresh with useTransitionRefresh", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function touch(type: string, y: number): void {
    const event = new Event(type, { cancelable: true, bubbles: true }) as Event & { touches: { clientX: number; clientY: number }[] };
    Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [{ clientX: 100, clientY: y }] });
    document.dispatchEvent(event);
  }

  it("shows refreshing until the page's new data has committed, then goes idle without reloading the document", async () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload });
    const next = defer<string>();
    const states: PullToRefresh[] = [];
    function Page() {
      const [source, setSource] = useState(() => fulfilled("old data"));
      const onRefresh = useTransitionRefresh(() => setSource(next.promise));
      states.push(usePullToRefresh({ isEnabled: true, onRefresh }));
      return (
        <Suspense fallback={<p data-testid="data">full-page loader</p>}>
          <Data source={source} />
        </Suspense>
      );
    }
    render(<Page />);
    await flush();

    await inAct(() => {
      touch("touchstart", 0);
      for (let y = 20; y <= 300; y += 20) touch("touchmove", y);
      touch("touchend", 300);
    });
    await flush();
    expect(states.at(-1)?.phase).toBe("refreshing");
    expect(screen.getByTestId("data").textContent).toBe("old data");

    await settle(() => {

      next.resolve("new data");

    });
    expect(screen.getByTestId("data").textContent).toBe("new data");
    expect(states.at(-1)?.phase).toBe("idle");
    expect(reload).not.toHaveBeenCalled();
  });
});
