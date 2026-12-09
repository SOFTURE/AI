// @vitest-environment happy-dom
import { KEPT_PAGE_REFRESH_KEY, resetKeptNavigationForTest, useKeptPageRefresh, type KeptPageRefreshOptions } from "@softure-ai/pwa/react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function Screen(props: KeptPageRefreshOptions) {
  useKeptPageRefresh(props);
  return null;
}

function setStandalone(isStandalone: boolean): void {
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({ matches: isStandalone && query.includes("standalone") }) as MediaQueryList);
}

function setWorker(postMessage: (message: unknown) => void): void {
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ active: { postMessage } }) } });
}

describe("useKeptPageRefresh", () => {
  beforeEach(() => {
    resetKeptNavigationForTest();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("refreshes a page rendered long ago once, with the latest refresh, and notes the render in the session", () => {
    setStandalone(false);
    const first = vi.fn();
    const latest = vi.fn();
    const renderedAt = Date.now() - 60_000;

    const { rerender } = render(<Screen renderedAt={renderedAt} refresh={first} staleAfterMs={10_000_000} />);
    rerender(<Screen renderedAt={renderedAt} refresh={latest} staleAfterMs={1000} />);

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(KEPT_PAGE_REFRESH_KEY)).toBe(String(renderedAt));
  });

  it("leaves a fresh render alone", () => {
    setStandalone(false);
    const refresh = vi.fn();

    render(<Screen renderedAt={Date.now()} refresh={refresh} />);

    expect(refresh).not.toHaveBeenCalled();
  });

  it("tells the worker the app runs installed, and a browser tab says nothing", async () => {
    const postMessage = vi.fn();
    setWorker(postMessage);
    setStandalone(true);

    render(<Screen renderedAt={Date.now()} refresh={vi.fn()} />);
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: "installed-app" }));

    cleanup();
    postMessage.mockClear();
    setStandalone(false);
    render(<Screen renderedAt={Date.now()} refresh={vi.fn()} />);
    await Promise.resolve();
    expect(postMessage).not.toHaveBeenCalled();
  });
});
