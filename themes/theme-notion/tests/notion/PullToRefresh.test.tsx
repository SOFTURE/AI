// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PullToRefresh, type PullToRefreshProps } from "../../src/notion/PullToRefresh.js";

afterEach(cleanup);

const COPY = { pull: "Pull down to refresh", release: "Release to refresh", refreshing: "Refreshing" };

function renderPull(props: Partial<PullToRefreshProps> = {}) {
  return render(<PullToRefresh phase="pulling" distance={36} thresholdPx={72} {...COPY} {...props} />);
}

function readChip(container: HTMLElement): HTMLElement {
  return container.querySelector('[data-slot="pull-to-refresh-chip"]') as HTMLElement;
}

describe("PullToRefresh", () => {
  it("draws nothing while idle", () => {
    const { container } = renderPull({ phase: "idle", distance: 0 });

    expect(container.innerHTML).toBe("");
  });

  it("says each phase's copy as a polite status", () => {
    const { rerender } = renderPull();
    const status = () => screen.getByRole("status");

    expect(status().getAttribute("aria-live")).toBe("polite");
    expect(status().textContent).toBe("Pull down to refresh");
    rerender(<PullToRefresh phase="ready" distance={80} thresholdPx={72} {...COPY} />);
    expect(status().textContent).toBe("Release to refresh");
    rerender(<PullToRefresh phase="refreshing" distance={72} thresholdPx={72} {...COPY} />);
    expect(status().textContent).toBe("Refreshing");
  });

  it("marks its phase on the root", () => {
    const { container } = renderPull({ phase: "ready", distance: 90 });

    expect(container.querySelector('[data-slot="pull-to-refresh"]')?.getAttribute("data-phase")).toBe("ready");
  });

  it("moves the chip down by the distance and fades it in until the threshold", () => {
    const { container, rerender } = renderPull();

    expect(readChip(container).style.transform).toBe("translateY(36px)");
    expect(readChip(container).style.opacity).toBe("0.5");
    rerender(<PullToRefresh phase="ready" distance={100} thresholdPx={72} {...COPY} />);
    expect(readChip(container).style.transform).toBe("translateY(100px)");
    expect(readChip(container).style.opacity).toBe("1");
  });

  it("shows the chip fully when the threshold is zero", () => {
    const { container } = renderPull({ thresholdPx: 0, distance: 0 });

    expect(readChip(container).style.opacity).toBe("1");
  });

  it("turns the icon with the pull, colours it once a release would refresh, and spins it while refreshing", () => {
    const { container, rerender } = renderPull();
    const icon = () => container.querySelector("svg");

    expect(icon()?.style.transform).toBe("rotate(135deg)");
    expect(icon()?.getAttribute("class")).not.toContain("text-primary");
    expect(icon()?.getAttribute("class")).not.toContain("animate-spin");
    rerender(<PullToRefresh phase="ready" distance={100} thresholdPx={72} {...COPY} />);
    expect(icon()?.style.transform).toBe("rotate(270deg)");
    expect(icon()?.getAttribute("class")).toContain("text-primary");
    rerender(<PullToRefresh phase="refreshing" distance={72} thresholdPx={72} {...COPY} />);
    expect(icon()?.getAttribute("class")).toContain("animate-spin");
    expect(icon()?.style.transform).toBe("");
  });

  it("sits at the top inside the safe-area inset, out of the pointer's way, and takes the app's classes", () => {
    const { container } = renderPull({ className: "z-40" });
    const root = container.querySelector('[data-slot="pull-to-refresh"]');

    expect(root?.className).toContain("pointer-events-none fixed inset-x-0 top-0");
    expect(root?.className).toContain("pt-[env(safe-area-inset-top)]");
    expect(root?.className).toContain("z-40");
    expect(root?.className).not.toContain("z-50");
    expect(readChip(container).className).toContain("-mt-10 size-10");
  });

  it("hides the icon from assistive technology", () => {
    const { container } = renderPull();

    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
