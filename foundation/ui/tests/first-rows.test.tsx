// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PendingRows, useFirstRows } from "../src/index.js";

// React reads this flag to know that updates are wrapped in act() outside @testing-library's render.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ROW_HEIGHT = "var(--app-row-height)";

function List({ total, first, onRender }: { total: number; first?: number; onRender?: (count: number) => void }) {
  const count = useFirstRows(total, first === undefined ? undefined : { first });
  onRender?.(count);
  const rows = Array.from({ length: count }, (_, index) => index);
  return (
    <ul>
      {rows.map((row) => (
        <li key={row} data-row>
          Row {row}
        </li>
      ))}
      <PendingRows as="li" count={total - count} rowHeight={ROW_HEIGHT} />
    </ul>
  );
}

function countRows(root: ParentNode): number {
  return root.querySelectorAll("[data-row]").length;
}

function tap(): void {
  window.dispatchEvent(new Event("pointerdown"));
}

function goBack(): void {
  window.dispatchEvent(new Event("popstate"));
}

/** Mounts a list, lets it draw every row (which marks the entry) and unmounts it, as when the owner leaves it. */
function completeAndLeave(): void {
  const view = render(<List total={30} />);
  expect(countRows(view.container)).toBe(30);
  view.unmount();
}

beforeEach(() => {
  tap();
  window.history.replaceState(null, "");
});

afterEach(cleanup);

describe("useFirstRows", () => {
  it("renders the first rows and a spacer for the rest on the server", () => {
    const html = renderToString(<List total={50} />);
    const container = document.createElement("div");
    container.innerHTML = html;
    expect(countRows(container)).toBe(20);
    const spacer = container.querySelector("[data-slot=pending-rows]");
    expect(spacer?.getAttribute("aria-hidden")).toBe("true");
    expect(spacer?.getAttribute("style")).toContain("--sft-pending-rows:30");
    expect(spacer?.getAttribute("style")).toContain(`height:calc(var(--sft-pending-rows) * ${ROW_HEIGHT})`);
  });

  it("hydrates the server's rows with no recoverable error and then draws every row", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(<List total={50} first={8} />);
    expect(countRows(container)).toBe(8);
    const onRecoverableError = vi.fn();
    const counts: number[] = [];
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(() => {
      root = hydrateRoot(container, <List total={50} first={8} onRender={(count) => counts.push(count)} />, {
        onRecoverableError,
      });
      return Promise.resolve();
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(counts[0]).toBe(8);
    expect(countRows(container)).toBe(50);
    expect(container.querySelector("[data-slot=pending-rows]")).toBeNull();
    act(() => root?.unmount());
    container.remove();
  });

  it("draws the first rows on the first render of a screen opened by a tap, then every row", () => {
    const counts: number[] = [];
    const view = render(<List total={50} onRender={(count) => counts.push(count)} />);
    expect(counts[0]).toBe(20);
    expect(countRows(view.container)).toBe(50);
  });

  it("draws every row from the first render on a marked entry reached by back or forward", () => {
    completeAndLeave();
    goBack();
    const counts: number[] = [];
    render(<List total={50} onRender={(count) => counts.push(count)} />);
    expect(counts[0]).toBe(50);
  });

  it("draws the first rows again once a tap starts another navigation", () => {
    completeAndLeave();
    goBack();
    tap();
    const counts: number[] = [];
    render(<List total={50} onRender={(count) => counts.push(count)} />);
    expect(counts[0]).toBe(20);
  });

  it("draws the first rows on back or forward to an entry that never had every row", () => {
    goBack();
    const counts: number[] = [];
    render(<List total={50} onRender={(count) => counts.push(count)} />);
    expect(counts[0]).toBe(20);
  });

  it("keeps the state the router stored in the entry when it marks it", () => {
    window.history.replaceState({ __NA: true, tree: ["page", {}] }, "");
    completeAndLeave();
    expect(window.history.state).toMatchObject({ __NA: true, tree: ["page", {}] });
    goBack();
    const counts: number[] = [];
    render(<List total={50} onRender={(count) => counts.push(count)} />);
    expect(counts[0]).toBe(50);
  });

  it("leaves an entry state that is not an object as it is", () => {
    window.history.replaceState("custom", "");
    completeAndLeave();
    expect(window.history.state).toBe("custom");
  });

  it("draws every row when the list is shorter than the first rows, and clamps odd inputs", () => {
    const counts: number[] = [];
    render(<List total={5} onRender={(count) => counts.push(count)} />);
    expect(counts[0]).toBe(5);
    const server = document.createElement("div");
    server.innerHTML = renderToString(<List total={10} first={-3} />);
    expect(countRows(server)).toBe(0);
    server.innerHTML = renderToString(<List total={10} first={2.7} />);
    expect(countRows(server)).toBe(2);
  });
});

describe("PendingRows", () => {
  it("renders nothing when no row is pending", () => {
    const { container } = render(<PendingRows count={0} rowHeight="3rem" />);
    expect(container.innerHTML).toBe("");
  });

  it("renders a hidden div by default and passes the class name", () => {
    const { container } = render(<PendingRows count={3} rowHeight="3rem" className="app-rows" />);
    const spacer = container.firstElementChild;
    expect(spacer?.tagName).toBe("DIV");
    expect(spacer?.getAttribute("aria-hidden")).toBe("true");
    expect(spacer?.getAttribute("class")).toBe("app-rows");
  });
});
