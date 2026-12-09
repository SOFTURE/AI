// @vitest-environment happy-dom
// The screen wake lock: asked when the page is shown, asked again after the page comes back, let go on stop, and a
// missing API or a refused request leaves the screen to lock as usual without an error for the app.
import {
  holdScreenWakeLock,
  isScreenWakeLockSupported,
  useScreenWakeLock,
  type ScreenWakeLock,
  type ScreenWakeLockEnvironment,
  type ScreenWakeLockSentinel,
} from "@softure-ai/pwa/react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeSentinel implements ScreenWakeLockSentinel {
  released = false;
  releaseCalls = 0;
  constructor(private readonly failRelease = false) {}
  release(): Promise<void> {
    this.releaseCalls += 1;
    this.released = true;
    return this.failRelease ? Promise.reject(new Error("release failed")) : Promise.resolve();
  }
}

interface FakePage {
  readonly environment: ScreenWakeLockEnvironment;
  readonly sentinels: FakeSentinel[];
  readonly setVisibility: (state: DocumentVisibilityState) => void;
  readonly listenerCount: () => number;
  requests: number;
}

interface FakePageOptions {
  readonly visibility?: DocumentVisibilityState;
  readonly hasWakeLock?: boolean;
  readonly request?: () => Promise<ScreenWakeLockSentinel>;
  readonly failRelease?: boolean;
}

function makePage(options: FakePageOptions = {}): FakePage {
  let visibility: DocumentVisibilityState = options.visibility ?? "visible";
  const listeners = new Set<() => void>();
  const sentinels: FakeSentinel[] = [];
  const page: FakePage = {
    sentinels,
    requests: 0,
    setVisibility: (state) => {
      visibility = state;
      // The browser lets the lock go with a hidden page.
      if (state === "hidden") for (const sentinel of sentinels) sentinel.released = true;
      for (const listener of [...listeners]) listener();
    },
    listenerCount: () => listeners.size,
    environment: {
      navigator: {},
      document: {
        get visibilityState() {
          return visibility;
        },
        addEventListener: (_type, listener) => listeners.add(listener),
        removeEventListener: (_type, listener) => listeners.delete(listener),
      },
    },
  };
  const wakeLock: ScreenWakeLock = {
    request: () => {
      page.requests += 1;
      if (options.request !== undefined) return options.request();
      const sentinel = new FakeSentinel(options.failRelease);
      sentinels.push(sentinel);
      return Promise.resolve(sentinel);
    },
  };
  if (options.hasWakeLock !== false) Object.assign(page.environment.navigator, { wakeLock });
  return page;
}

async function flush(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
}

describe("holdScreenWakeLock", () => {
  let warnings: unknown[][];

  beforeEach(() => {
    warnings = [];
    vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warnings.push(args);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks for the screen lock at once when the page is shown, and reports it held", async () => {
    const page = makePage();
    const changes: boolean[] = [];

    const hold = holdScreenWakeLock(page.environment, { onChange: (isHeld) => changes.push(isHeld) });
    await flush();

    expect(hold.isSupported).toBe(true);
    expect(page.requests).toBe(1);
    expect(changes).toEqual([true]);
    hold.stop();
  });

  it("waits for a hidden page to be shown before asking", async () => {
    const page = makePage({ visibility: "hidden" });

    const hold = holdScreenWakeLock(page.environment);
    await flush();
    expect(page.requests).toBe(0);

    page.setVisibility("visible");
    await flush();
    expect(page.requests).toBe(1);
    hold.stop();
  });

  it("asks again after the page was hidden and shown, as the browser dropped the lock", async () => {
    const page = makePage();
    const changes: boolean[] = [];
    const hold = holdScreenWakeLock(page.environment, { onChange: (isHeld) => changes.push(isHeld) });
    await flush();

    page.setVisibility("hidden");
    await flush();
    page.setVisibility("visible");
    await flush();

    expect(page.requests).toBe(2);
    expect(changes).toEqual([true, false, true]);
    hold.stop();
  });

  it("does not ask twice while it holds the lock or a request is on its way", async () => {
    let grant: (sentinel: ScreenWakeLockSentinel) => void = () => undefined;
    const page = makePage({ request: () => new Promise((resolve) => (grant = resolve)) });
    const hold = holdScreenWakeLock(page.environment);

    page.setVisibility("visible");
    page.setVisibility("visible");
    expect(page.requests).toBe(1);

    grant(new FakeSentinel());
    await flush();
    page.setVisibility("visible");
    await flush();
    expect(page.requests).toBe(1);
    hold.stop();
  });

  it("lets the screen lock again on stop and stops listening", async () => {
    const page = makePage();
    const changes: boolean[] = [];
    const hold = holdScreenWakeLock(page.environment, { onChange: (isHeld) => changes.push(isHeld) });
    await flush();

    hold.stop();
    hold.stop();

    expect(page.sentinels[0]?.releaseCalls).toBe(1);
    expect(page.listenerCount()).toBe(0);
    expect(changes).toEqual([true, false]);
    page.setVisibility("visible");
    await flush();
    expect(page.requests).toBe(1);
  });

  it("stops without a release when the lock was never granted", () => {
    const page = makePage({ visibility: "hidden" });
    const changes: boolean[] = [];
    const hold = holdScreenWakeLock(page.environment, { onChange: (isHeld) => changes.push(isHeld) });

    hold.stop();

    expect(changes).toEqual([]);
    expect(page.listenerCount()).toBe(0);
  });

  it("does not release twice a lock the hidden page already lost", async () => {
    const page = makePage();
    const hold = holdScreenWakeLock(page.environment);
    await flush();
    const [sentinel] = page.sentinels;
    page.setVisibility("hidden");

    hold.stop();

    expect(sentinel?.releaseCalls).toBe(0);
  });

  it("does not release a lock the browser dropped by itself while the page stayed shown", async () => {
    const page = makePage();
    const changes: boolean[] = [];
    const hold = holdScreenWakeLock(page.environment, { onChange: (isHeld) => changes.push(isHeld) });
    await flush();
    const [sentinel] = page.sentinels;
    if (sentinel !== undefined) sentinel.released = true;

    hold.stop();

    expect(sentinel?.releaseCalls).toBe(0);
    expect(changes).toEqual([true, false]);
  });

  it("reports nothing when the page hides before any lock was granted", async () => {
    const page = makePage({ visibility: "hidden" });
    const changes: boolean[] = [];
    const hold = holdScreenWakeLock(page.environment, { onChange: (isHeld) => changes.push(isHeld) });

    page.setVisibility("hidden");
    await flush();

    expect(changes).toEqual([]);
    hold.stop();
  });

  it("lets go of a lock granted after stop", async () => {
    let grant: (sentinel: ScreenWakeLockSentinel) => void = () => undefined;
    const page = makePage({ request: () => new Promise((resolve) => (grant = resolve)) });
    const changes: boolean[] = [];
    const hold = holdScreenWakeLock(page.environment, { onChange: (isHeld) => changes.push(isHeld) });

    hold.stop();
    const late = new FakeSentinel();
    grant(late);
    await flush();

    expect(late.releaseCalls).toBe(1);
    expect(changes).toEqual([]);
  });

  it("reports a failed release on the console and nothing else", async () => {
    const page = makePage({ failRelease: true });
    const hold = holdScreenWakeLock(page.environment);
    await flush();

    hold.stop();
    await flush();

    expect(warnings).toEqual([["@softure-ai/pwa: releasing the screen wake lock failed", new Error("release failed")]]);
  });

  it("reports a refused request on the console and asks again when the page is next shown", async () => {
    let refuse = true;
    const page = makePage({
      request: () => (refuse ? Promise.reject(new DOMException("battery low", "NotAllowedError")) : Promise.resolve(new FakeSentinel())),
    });
    const changes: boolean[] = [];
    const hold = holdScreenWakeLock(page.environment, { onChange: (isHeld) => changes.push(isHeld) });
    await flush();

    expect(changes).toEqual([]);
    expect(warnings.map((args) => args[0])).toEqual(["@softure-ai/pwa: the screen wake lock was refused; the screen may lock as usual"]);

    refuse = false;
    page.setVisibility("visible");
    await flush();
    expect(changes).toEqual([true]);
    hold.stop();
  });

  it("does nothing in a browser without the API", () => {
    const page = makePage({ hasWakeLock: false });

    const hold = holdScreenWakeLock(page.environment);
    hold.stop();

    expect(hold.isSupported).toBe(false);
    expect(page.listenerCount()).toBe(0);
    expect(isScreenWakeLockSupported(page.environment)).toBe(false);
    expect(isScreenWakeLockSupported(makePage().environment)).toBe(true);
  });
});

function Holder({ isActive, environment }: { readonly isActive: boolean; readonly environment?: ScreenWakeLockEnvironment }) {
  const { isHeld } = useScreenWakeLock(isActive, environment);
  return <p>{isHeld ? "held" : "free"}</p>;
}

describe("useScreenWakeLock", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("holds the screen while active and lets it go when it turns inactive", async () => {
    const page = makePage();
    const view = render(<Holder isActive environment={page.environment} />);
    await act(flush);
    expect(screen.getByText("held")).toBeTruthy();

    view.rerender(<Holder isActive={false} environment={page.environment} />);
    await act(flush);

    expect(screen.getByText("free")).toBeTruthy();
    expect(page.sentinels[0]?.releaseCalls).toBe(1);
  });

  it("asks for nothing while inactive", async () => {
    const page = makePage();
    render(<Holder isActive={false} environment={page.environment} />);
    await act(flush);

    expect(page.requests).toBe(0);
    expect(screen.getByText("free")).toBeTruthy();
  });

  it("lets the screen go when the component unmounts", async () => {
    const page = makePage();
    const view = render(<Holder isActive environment={page.environment} />);
    await act(flush);

    view.unmount();

    expect(page.sentinels[0]?.releaseCalls).toBe(1);
  });

  it("uses the page's own navigator and document by default", async () => {
    const sentinel = new FakeSentinel();
    const request = vi.fn(() => Promise.resolve(sentinel));
    vi.stubGlobal("navigator", { ...navigator, wakeLock: { request } });
    render(<Holder isActive />);
    await act(flush);

    expect(request).toHaveBeenCalledWith("screen");
    expect(screen.getByText("held")).toBeTruthy();
  });
});
