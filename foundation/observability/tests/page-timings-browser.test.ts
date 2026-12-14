// @vitest-environment happy-dom
// The browser reporter: a path maps to its route pattern, a hard load reports its three timings once, a link click
// reports the screen change once the new screen is settled and painted, and batches leave by beacon (or keepalive
// fetch) at the batch size, on hidden, on pagehide and on the interval.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { matchRoutePattern, type PageTimingEntry, type PageTimings, type PageTimingsOptions } from "../src/browser/index.js";

const ROUTES = ["/reels", "/reels/[reelId]", "/reels/[reelId]/watch", "/clips", "/clips/history", "/clips/[clipId]", "/docs/[...slug]"];

describe("matchRoutePattern", () => {
  it.each([
    ["/reels", "/reels"],
    ["/reels/", "/reels"],
    ["/reels/1f3c", "/reels/[reelId]"],
    ["/reels/1f3c/watch", "/reels/[reelId]/watch"],
    ["/clips/history", "/clips/history"],
    ["/clips/abc", "/clips/[clipId]"],
    ["/docs/a", "/docs/[...slug]"],
    ["/docs/a/b/c", "/docs/[...slug]"],
  ])("maps %s to %s", (pathname, pattern) => {
    expect(matchRoutePattern(pathname, ROUTES)).toBe(pattern);
  });

  it.each(["/", "/docs", "/reels/1f3c/edit", "/spend", ""])("maps %s to nothing", (pathname) => {
    expect(matchRoutePattern(pathname, ROUTES)).toBeNull();
  });

  it("prefers the pattern with fewer dynamic segments whatever the order", () => {
    expect(matchRoutePattern("/clips/history", ["/clips/[clipId]", "/clips/history"])).toBe("/clips/history");
    expect(matchRoutePattern("/a/b", ["/[x]/[y]", "/a/[y]", "/[x]/b"])).toBe("/a/[y]");
  });

  it("matches nothing against an empty list", () => {
    expect(matchRoutePattern("/reels", [])).toBeNull();
  });
});

type Beacon = { url: string; entries: PageTimingEntry[] };

let beacons: Beacon[];
let fetches: { url: string; init: RequestInit }[];
let isBeaconAccepted: boolean;
let isPhone: boolean;
let navigationEntry: Partial<PerformanceNavigationTiming> | undefined;
let paintEntry: { startTime: number } | undefined;
let clock: number;
let frames: { id: number; run: () => void }[];
let nextFrameId: number;
let reporter: PageTimings | null;

async function readBeaconBody(data: BodyInit | null | undefined): Promise<PageTimingEntry[]> {
  if (!(data instanceof Blob)) throw new Error("the beacon carries a Blob");
  const text = await data.text();
  return (JSON.parse(text) as { entries: PageTimingEntry[] }).entries;
}

const pendingBodies: Promise<void>[] = [];

async function readBeacons(): Promise<Beacon[]> {
  await Promise.all(pendingBodies);
  return beacons;
}

/** Runs the queued animation frames, `count` rounds. */
function runFrames(count = 1): void {
  for (let round = 0; round < count; round += 1) {
    const due = frames.splice(0);
    for (const frame of due) frame.run();
  }
}

async function start(options: Partial<PageTimingsOptions> = {}): Promise<PageTimings> {
  // A fresh module per test: the hard load is reported once per document, kept in the module.
  vi.resetModules();
  const { startPageTimings } = await import("../src/browser/page-timings.js");
  reporter = startPageTimings({ url: "/page-timings", routes: ROUTES, ...options });
  return reporter;
}

function clickLink(href: string, init: MouseEventInit = {}, attributes: Record<string, string> = {}): void {
  const link = document.createElement("a");
  link.href = href;
  for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
  const label = document.createElement("span");
  link.append(label);
  // The app's router takes the click; the test document must not navigate.
  link.addEventListener("click", (event) => event.preventDefault());
  document.body.append(link);
  label.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
  link.remove();
}

beforeEach(() => {
  vi.useFakeTimers();
  beacons = [];
  fetches = [];
  isBeaconAccepted = true;
  isPhone = false;
  clock = 1_000;
  frames = [];
  nextFrameId = 1;
  reporter = null;
  navigationEntry = { name: "http://localhost:3000/reels", responseStart: 180, loadEventEnd: 2_400 };
  paintEntry = { startTime: 950 };
  window.history.replaceState(null, "", "/reels");
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.spyOn(performance, "getEntriesByType").mockImplementation((type) => (type === "navigation" && navigationEntry !== undefined ? [navigationEntry as PerformanceEntry] : []));
  vi.spyOn(performance, "getEntriesByName").mockImplementation((name) => (name === "first-contentful-paint" && paintEntry !== undefined ? [paintEntry as PerformanceEntry] : []));
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    const id = nextFrameId++;
    frames.push({ id, run: () => callback(clock) });
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    frames = frames.filter((frame) => frame.id !== id);
  });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: isPhone && query === "(max-width: 768px)", media: query }));
  Object.defineProperty(navigator, "sendBeacon", {
    configurable: true,
    value: (url: string, data?: BodyInit | null) => {
      if (!isBeaconAccepted) return false;
      pendingBodies.push(readBeaconBody(data).then((entries) => void beacons.push({ url, entries })));
      return true;
    },
  });
  vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => {
    fetches.push({ url, init });
    return Promise.resolve(new Response(null, { status: 204 }));
  }));
  Object.defineProperty(document, "readyState", { configurable: true, get: () => "complete" });
});

afterEach(() => {
  reporter?.stop();
  pendingBodies.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("startPageTimings: the hard load", () => {
  it("reports time to first byte, first contentful paint and load in seconds, by route pattern", async () => {
    navigationEntry = { ...navigationEntry, name: `${window.location.origin}/reels/1f3c` };
    const timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    expect(await readBeacons()).toEqual([
      {
        url: "/page-timings",
        entries: [
          { route: "/reels/[reelId]", device: "desk", timing: "ttfb", seconds: 0.18 },
          { route: "/reels/[reelId]", device: "desk", timing: "load", seconds: 2.4 },
          { route: "/reels/[reelId]", device: "desk", timing: "fcp", seconds: 0.95 },
        ],
      },
    ]);
  });

  it("labels a phone-sized viewport as a phone", async () => {
    isPhone = true;
    const timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    expect((await readBeacons())[0]?.entries.map((entry) => entry.device)).toEqual(["phone", "phone", "phone"]);
  });

  it("asks its own phone query", async () => {
    isPhone = true;
    const timings = await start({ phoneQuery: "(max-width: 400px)" });
    vi.advanceTimersByTime(0);
    timings.flush();
    expect((await readBeacons())[0]?.entries[0]?.device).toBe("desk");
  });

  it("labels a browser without matchMedia as a desk", async () => {
    vi.stubGlobal("matchMedia", undefined);
    const timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    expect((await readBeacons())[0]?.entries[0]?.device).toBe("desk");
  });

  it("records a first contentful paint that comes after the load once the browser reports it", async () => {
    paintEntry = undefined;
    const observers: { callback: PerformanceObserverCallback; isConnected: boolean; options: unknown }[] = [];
    vi.stubGlobal(
      "PerformanceObserver",
      class {
        private readonly entry: { callback: PerformanceObserverCallback; isConnected: boolean; options: unknown };
        constructor(callback: PerformanceObserverCallback) {
          this.entry = { callback, isConnected: false, options: null };
          observers.push(this.entry);
        }
        observe(options: unknown): void {
          this.entry.options = options;
          this.entry.isConnected = true;
        }
        disconnect(): void {
          this.entry.isConnected = false;
        }
      },
    );
    const deliver = (entries: { name: string; startTime: number }[]) => {
      const list = { getEntriesByName: (name: string) => entries.filter((entry) => entry.name === name) } as unknown as PerformanceObserverEntryList;
      observers[0]?.callback(list, {} as PerformanceObserver);
    };
    const timings = await start();
    vi.advanceTimersByTime(0);
    expect(observers.map((observer) => [observer.options, observer.isConnected])).toEqual([[{ type: "paint", buffered: true }, true]]);
    deliver([{ name: "first-paint", startTime: 1_800 }]);
    expect(observers[0]?.isConnected).toBe(true);
    deliver([{ name: "first-contentful-paint", startTime: 2_900 }]);
    expect(observers[0]?.isConnected).toBe(false);
    timings.flush();
    expect((await readBeacons())[0]?.entries.map((entry) => [entry.timing, entry.seconds])).toEqual([
      ["ttfb", 0.18],
      ["load", 2.4],
      ["fcp", 2.9],
    ]);
  });

  it("stops waiting for the paint when stopped", async () => {
    paintEntry = undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      "PerformanceObserver",
      class {
        observe(): void {}
        disconnect = disconnect;
      },
    );
    const timings = await start();
    vi.advanceTimersByTime(0);
    timings.stop();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("leaves the paint out when the browser has none and cannot observe one", async () => {
    paintEntry = undefined;
    vi.stubGlobal("PerformanceObserver", undefined);
    const timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    expect((await readBeacons())[0]?.entries.map((entry) => entry.timing)).toEqual(["ttfb", "load"]);
  });

  it("waits for the load event when the document is still loading", async () => {
    Object.defineProperty(document, "readyState", { configurable: true, get: () => "loading" });
    const timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
    window.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(0);
    timings.flush();
    expect((await readBeacons())[0]?.entries).toHaveLength(3);
  });

  it("reports nothing before the load handlers finished or without a navigation entry", async () => {
    navigationEntry = { name: "http://localhost:3000/reels", responseStart: 180, loadEventEnd: 0 };
    let timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    timings.stop();
    navigationEntry = undefined;
    timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
  });

  it("labels the load by the document's own path, not the path the app moved to since", async () => {
    navigationEntry = { ...navigationEntry, name: `${window.location.origin}/clips` };
    window.history.replaceState(null, "", "/reels/1f3c");
    const timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    expect((await readBeacons())[0]?.entries.map((entry) => entry.route)).toEqual(["/clips", "/clips", "/clips"]);
  });

  it("reports nothing for a path outside the route list", async () => {
    navigationEntry = { ...navigationEntry, name: `${window.location.origin}/login?next=/reels` };
    const timings = await start();
    vi.advanceTimersByTime(0);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
  });

  it("reports the hard load once per document, however often it starts", async () => {
    vi.resetModules();
    const { startPageTimings } = await import("../src/browser/page-timings.js");
    const first = startPageTimings({ url: "/page-timings", routes: ROUTES });
    vi.advanceTimersByTime(0);
    first.stop();
    const second = startPageTimings({ url: "/page-timings", routes: ROUTES });
    vi.advanceTimersByTime(0);
    second.stop();
    expect((await readBeacons()).flatMap((beacon) => beacon.entries)).toHaveLength(3);
  });

  it("reports nothing when stopped before the load was read", async () => {
    const timings = await start();
    timings.stop();
    vi.advanceTimersByTime(0);
    expect(await readBeacons()).toEqual([]);
  });
});

describe("startPageTimings: a screen change", () => {
  async function startQuiet(options: Partial<PageTimingsOptions> = {}): Promise<PageTimings> {
    navigationEntry = undefined;
    return start(options);
  }

  it("measures from the link click to the first painted frame of the settled screen", async () => {
    let isReady = false;
    const timings = await startQuiet({ isSettled: () => isReady });
    clickLink("/clips");
    clock = 1_300;
    window.history.pushState(null, "", "/clips");
    timings.shown("/clips");
    runFrames(2);
    clock = 1_650;
    isReady = true;
    runFrames(1);
    clock = 1_666;
    runFrames(1);
    timings.flush();
    expect(await readBeacons()).toEqual([{ url: "/page-timings", entries: [{ route: "/clips", device: "desk", timing: "screen", seconds: 0.666 }] }]);
  });

  it("counts the screen as shown when the path changed when the app gives no settle check", async () => {
    const timings = await startQuiet();
    clickLink("/reels/9a/watch");
    clock = 1_200;
    timings.shown("/reels/9a/watch");
    runFrames(2);
    timings.flush();
    expect((await readBeacons())[0]?.entries).toEqual([{ route: "/reels/[reelId]/watch", device: "desk", timing: "screen", seconds: 0.2 }]);
  });

  it("reports one change once, not again on a later path report", async () => {
    const timings = await startQuiet();
    clickLink("/clips");
    timings.shown("/clips");
    runFrames(2);
    timings.shown("/clips");
    runFrames(2);
    timings.flush();
    expect((await readBeacons())[0]?.entries).toHaveLength(1);
  });

  it("ignores a path report without a navigation and a report of another path", async () => {
    const timings = await startQuiet();
    timings.shown("/clips");
    runFrames(2);
    clickLink("/clips");
    timings.shown("/reels/1");
    runFrames(2);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
  });

  it("drops a screen that never settles within the timeout", async () => {
    const timings = await startQuiet({ isSettled: () => false, settleTimeoutMs: 5_000 });
    clickLink("/clips");
    timings.shown("/clips");
    runFrames(3);
    vi.advanceTimersByTime(5_000);
    runFrames(3);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
    expect(frames).toEqual([]);
  });

  it("drops a navigation reported later than the timeout", async () => {
    const timings = await startQuiet({ settleTimeoutMs: 5_000 });
    clickLink("/clips");
    clock += 5_001;
    timings.shown("/clips");
    runFrames(2);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
  });

  it.each([
    ["a right button", "/clips", { button: 2 }, {}],
    ["a modifier key", "/clips", { metaKey: true }, {}],
    ["ctrl", "/clips", { ctrlKey: true }, {}],
    ["shift", "/clips", { shiftKey: true }, {}],
    ["alt", "/clips", { altKey: true }, {}],
    ["another origin", "https://elsewhere.example/clips", {}, {}],
    ["the same path", "/reels?tab=2", {}, {}],
    ["a new tab", "/clips", {}, { target: "_blank" }],
    ["a download", "/clips", {}, { download: "" }],
  ])("starts nothing on a click with %s", async (_name, href, init, attributes) => {
    const timings = await startQuiet();
    clickLink(href, init, attributes);
    timings.shown("/clips");
    runFrames(2);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
  });

  it("follows a link that names its own frame", async () => {
    const timings = await startQuiet();
    clickLink("/clips", {}, { target: "_self" });
    timings.shown("/clips");
    runFrames(2);
    timings.flush();
    expect((await readBeacons())[0]?.entries).toHaveLength(1);
  });

  it("starts nothing on a click outside a link", async () => {
    const timings = await startQuiet();
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
    document.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
    timings.shown("/clips");
    runFrames(2);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
  });

  it("measures a back or forward step to whatever path it shows", async () => {
    const timings = await startQuiet();
    window.dispatchEvent(new PopStateEvent("popstate"));
    clock = 1_400;
    timings.shown("/clips/history");
    runFrames(2);
    timings.flush();
    expect((await readBeacons())[0]?.entries).toEqual([{ route: "/clips/history", device: "desk", timing: "screen", seconds: 0.4 }]);
  });

  it("measures a navigation the app marks itself, with or without its path", async () => {
    const timings = await startQuiet();
    timings.markNavigation("/clips");
    clock = 1_100;
    timings.shown("/clips");
    runFrames(2);
    timings.markNavigation();
    clock = 1_300;
    timings.shown("/reels");
    runFrames(2);
    timings.flush();
    expect((await readBeacons())[0]?.entries.map((entry) => [entry.route, entry.seconds])).toEqual([
      ["/clips", 0.1],
      ["/reels", 0.2],
    ]);
  });

  it("reports nothing for a screen outside the route list", async () => {
    const timings = await startQuiet();
    clickLink("/elsewhere");
    timings.shown("/elsewhere");
    runFrames(2);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
  });

  it("caps a timing at 300 seconds", async () => {
    const timings = await startQuiet({ settleTimeoutMs: 1_000_000 });
    clickLink("/clips");
    timings.shown("/clips");
    clock += 400_000;
    runFrames(2);
    timings.flush();
    expect((await readBeacons())[0]?.entries[0]?.seconds).toBe(300);
  });

  it("drops a negative timing", async () => {
    const timings = await startQuiet();
    clickLink("/clips");
    clock = 500;
    timings.shown("/clips");
    runFrames(2);
    timings.flush();
    expect(await readBeacons()).toEqual([]);
  });

  it("stops waiting for a screen and starts nothing after stop", async () => {
    const timings = await startQuiet({ isSettled: () => false });
    clickLink("/clips");
    timings.shown("/clips");
    runFrames(1);
    timings.stop();
    expect(frames).toEqual([]);
    clickLink("/clips/history");
    timings.shown("/clips/history");
    runFrames(2);
    timings.flush();
    timings.stop();
    expect(await readBeacons()).toEqual([]);
  });
});

describe("startPageTimings: sending", () => {
  async function startWithScreens(options: Partial<PageTimingsOptions> = {}): Promise<{ timings: PageTimings; change: (path: string) => void }> {
    navigationEntry = undefined;
    const timings = await start(options);
    return {
      timings,
      change: (path) => {
        clickLink(path);
        timings.shown(path);
        runFrames(2);
      },
    };
  }

  it("sends a batch as soon as it is full", async () => {
    const { change } = await startWithScreens({ maxBatch: 2 });
    change("/clips");
    expect(await readBeacons()).toEqual([]);
    change("/reels/1");
    expect((await readBeacons())[0]?.entries.map((entry) => entry.route)).toEqual(["/clips", "/reels/[reelId]"]);
  });

  it("sends waiting entries when the page is hidden or left, and on the interval", async () => {
    const { change } = await startWithScreens({ flushIntervalMs: 10_000 });
    change("/clips");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    change("/reels/1");
    window.dispatchEvent(new Event("pagehide"));
    change("/clips/history");
    vi.advanceTimersByTime(10_000);
    vi.advanceTimersByTime(10_000);
    expect((await readBeacons()).map((beacon) => beacon.entries.map((entry) => entry.route))).toEqual([["/clips"], ["/reels/[reelId]"], ["/clips/history"]]);
  });

  it("sends nothing when nothing waits", async () => {
    const { timings } = await startWithScreens();
    timings.flush();
    window.dispatchEvent(new Event("pagehide"));
    expect(await readBeacons()).toEqual([]);
    expect(fetches).toEqual([]);
  });

  it("falls back to a keepalive fetch when the beacon is refused or missing", async () => {
    const { timings, change } = await startWithScreens();
    isBeaconAccepted = false;
    change("/clips");
    timings.flush();
    Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: undefined });
    change("/clips/history");
    timings.flush();
    expect(fetches.map(({ url, init }) => [url, init.method, init.keepalive, init.credentials, JSON.parse(init.body as string) as unknown])).toEqual([
      ["/page-timings", "POST", true, "same-origin", { entries: [{ route: "/clips", device: "desk", timing: "screen", seconds: 0 }] }],
      ["/page-timings", "POST", true, "same-origin", { entries: [{ route: "/clips/history", device: "desk", timing: "screen", seconds: 0 }] }],
    ]);
  });

  it("drops a report the fallback fetch cannot send", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
    const { timings, change } = await startWithScreens();
    isBeaconAccepted = false;
    change("/clips");
    timings.flush();
    await Promise.resolve();
    expect(await readBeacons()).toEqual([]);
  });

  it("sends the rest on stop and removes its listeners", async () => {
    const { timings, change } = await startWithScreens();
    change("/clips");
    timings.stop();
    timings.stop();
    window.dispatchEvent(new PopStateEvent("popstate"));
    timings.shown("/reels");
    runFrames(2);
    window.dispatchEvent(new Event("pagehide"));
    expect((await readBeacons()).map((beacon) => beacon.entries.length)).toEqual([1]);
  });
});
