// @vitest-environment happy-dom
import { resetKeptScreenClockForTest, useKeptScreenRefresh, type KeptScreenRefreshOptions } from "@softure-ai/pwa/react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SERVER_NOW = 1_765_000_000_000;

function Screen(props: KeptScreenRefreshOptions) {
  useKeptScreenRefresh(props);
  return null;
}

describe("useKeptScreenRefresh", () => {
  let now = SERVER_NOW;

  beforeEach(() => {
    resetKeptScreenClockForTest();
    now = SERVER_NOW + 250;
    vi.spyOn(Date, "now").mockImplementation(() => now);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("leaves the first showing alone and refreshes the same render shown again 40 s later, with the latest refresh", () => {
    const first = vi.fn();
    const shown = render(<Screen renderedAt={SERVER_NOW} refresh={first} />);
    shown.unmount();
    now += 40_000;

    const stale = vi.fn();
    const latest = vi.fn();
    const again = render(<Screen renderedAt={SERVER_NOW} refresh={stale} />);
    expect(first).not.toHaveBeenCalled();
    expect(stale).toHaveBeenCalledTimes(1);
    again.rerender(<Screen renderedAt={SERVER_NOW} refresh={latest} />);
    expect(latest).not.toHaveBeenCalled();
  });

  it("leaves a new render alone", () => {
    render(<Screen renderedAt={SERVER_NOW} refresh={vi.fn()} />);
    cleanup();
    now += 40_000;
    const refresh = vi.fn();
    render(<Screen renderedAt={now - 250} refresh={refresh} />);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("uses the latest refresh when the screen is shown again in the same mount", () => {
    const first = vi.fn();
    const latest = vi.fn();
    const shown = render(<Screen renderedAt={SERVER_NOW} refresh={first} />);
    shown.rerender(<Screen renderedAt={SERVER_NOW} refresh={latest} />);
    now += 40_000;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });
});
