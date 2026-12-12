// @vitest-environment happy-dom
// A screen with running work re-reads only when the queue changed: the first answer is the baseline, a new version
// calls back once, an idle queue calls back once, the hidden tab pauses, a failure backs off, a 401 stops.
import { useJobsChange, type UseJobsChangeOptions } from "@softure-ai/jobs/react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { readonly status: number; readonly body: unknown } | Error;

let answers: Answer[];
let fallback: Answer;
let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
let hidden: boolean;
let onChange: ReturnType<typeof vi.fn<() => void>>;

function change(version: string, active = 1): Answer {
  return { status: 200, body: { version, active } };
}

function answer(...next: Answer[]): void {
  answers.push(...next);
}

async function wait(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function calls(): number {
  return fetchMock.mock.calls.length;
}

function render(options: Partial<UseJobsChangeOptions> = {}) {
  return renderHook(() => {
    useJobsChange({ onChange, ...options });
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  answers = [];
  fallback = change("a");
  hidden = false;
  onChange = vi.fn<() => void>();
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => {
    const next = answers.shift() ?? fallback;
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(new Response(JSON.stringify(next.body), { status: next.status, headers: { "content-type": "application/json" } }));
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useJobsChange", () => {
  it("polls the default route at once and every 3 s, never cached, and takes the first answer as the baseline", async () => {
    render();
    await wait(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/jobs/change");
    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe("no-store");
    await wait(2999);
    expect(calls()).toBe(1);
    await wait(1);
    expect(calls()).toBe(2);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("calls back once per new version, on the app's route and interval", async () => {
    answer(change("a"), change("a"), change("b"), change("b"), change("c"));
    render({ url: "/work-status", intervalMs: 1000 });
    await wait(0);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/work-status");
    await wait(1000);
    expect(onChange).not.toHaveBeenCalled();
    await wait(1000);
    expect(onChange).toHaveBeenCalledTimes(1);
    await wait(1000);
    expect(onChange).toHaveBeenCalledTimes(1);
    await wait(1000);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("calls back once when the queue is idle, then again only on a new version", async () => {
    answer(change("a", 0), change("a", 0), change("a", 0), change("b", 1), change("c", 0), change("c", 0));
    render({ intervalMs: 1000 });
    await wait(0);
    expect(onChange).toHaveBeenCalledTimes(1);
    await wait(2000);
    expect(onChange).toHaveBeenCalledTimes(1);
    await wait(1000);
    expect(onChange).toHaveBeenCalledTimes(2);
    await wait(1000);
    expect(onChange).toHaveBeenCalledTimes(3);
    await wait(1000);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("calls the newest callback without restarting the polling", async () => {
    answer(change("a"), change("b"));
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const { rerender } = renderHook(({ callback }: { callback: () => void }) => {
      useJobsChange({ onChange: callback, intervalMs: 1000 });
    }, { initialProps: { callback: first } });
    await wait(0);
    rerender({ callback: second });
    await wait(1000);
    expect(calls()).toBe(2);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("pauses while the tab is hidden and polls at once when it shows again or the browser is back online", async () => {
    answer(change("a"), change("b"));
    render({ intervalMs: 1000 });
    await wait(0);
    hidden = true;
    await wait(5000);
    expect(calls()).toBe(1);
    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(calls()).toBe(2);
    expect(onChange).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(calls()).toBe(3);
    hidden = true;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(calls()).toBe(3);
  });

  it("doubles the interval after a failure or a body that is not a change, up to the cap, and resets on a good answer", async () => {
    answer(new Error("offline"), { status: 500, body: { error: "jobs.failed" } }, { status: 200, body: { version: 7 } }, change("a"), change("a"));
    render({ intervalMs: 1000, maxIntervalMs: 3000 });
    await wait(0);
    expect(calls()).toBe(1);
    await wait(1999);
    expect(calls()).toBe(1);
    await wait(1);
    expect(calls()).toBe(2);
    await wait(3000);
    expect(calls()).toBe(3);
    await wait(3000);
    expect(calls()).toBe(4);
    await wait(1000);
    expect(calls()).toBe(5);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("stops on a 401 and when the screen unmounts", async () => {
    answer({ status: 401, body: { error: "auth.unauthorized" } });
    render({ intervalMs: 1000 });
    await wait(5000);
    expect(calls()).toBe(1);
    cleanup();

    const { unmount } = render({ intervalMs: 1000 });
    await wait(0);
    expect(calls()).toBe(2);
    unmount();
    await wait(5000);
    expect(calls()).toBe(2);
  });

  it("cuts off a poll that hangs and drops an answer that lands after the unmount", async () => {
    let release: (() => void) | undefined;
    fetchMock.mockImplementationOnce((_url, init) => new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      release = () => resolve(new Response(JSON.stringify({ version: "z", active: 0 })));
    }));
    render({ intervalMs: 1000 });
    await wait(29_999);
    expect(calls()).toBe(1);
    await wait(1);
    await wait(2000);
    expect(calls()).toBe(2);

    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => {
      release = () => resolve(new Response(JSON.stringify({ version: "z", active: 0 })));
    }));
    cleanup();
    const { unmount } = render({ intervalMs: 1000 });
    await wait(0);
    unmount();
    await act(async () => {
      release?.();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(onChange).toHaveBeenCalledTimes(0);
  });
});
