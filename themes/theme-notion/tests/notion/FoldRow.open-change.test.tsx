// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FoldRow } from "../../src/notion/FoldRow.js";

afterEach(cleanup);

/** Opens or folds the row's `<details>` as a reader's click does: the state flips and the DOM fires `toggle`. */
function toggle(details: HTMLDetailsElement, isOpen: boolean): void {
  act(() => {
    details.open = isOpen;
  });
}

function findDetails(container: HTMLElement): HTMLDetailsElement {
  const details = container.querySelector("details");
  if (details === null) throw new Error("the row has no details");
  return details;
}

/** A client row that renders its opened content only once it was opened. */
function LazyRow({ actions }: { readonly actions?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <FoldRow title="clip.mp4" badges={[]} actions={actions} onOpenChange={setIsOpen}>
      {isOpen ? <p data-body="">Body</p> : null}
    </FoldRow>
  );
}

describe("FoldRow onOpenChange", () => {
  it("is called with the new state each time the reader opens or folds the row", () => {
    const onOpenChange = vi.fn<(isOpen: boolean) => void>();
    const { container } = render(<FoldRow title="a" badges={[]} onOpenChange={onOpenChange} />);
    const details = findDetails(container);

    toggle(details, true);
    toggle(details, false);

    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it("lets a client row render its content only while open, with or without actions", () => {
    for (const actions of [undefined, "x"]) {
      const { container, unmount } = render(<LazyRow actions={actions} />);
      const details = findDetails(container);
      expect(container.querySelector("[data-body]")).toBeNull();

      toggle(details, true);
      expect(container.querySelector("[data-body]")?.textContent).toBe("Body");

      toggle(details, false);
      expect(container.querySelector("[data-body]")).toBeNull();
      unmount();
    }
  });

  it("leaves the markup as it was with or without the callback", () => {
    const plain = renderToStaticMarkup(<FoldRow title="a" badges={[]} actions="x" />);
    const withCallback = renderToStaticMarkup(<FoldRow title="a" badges={[]} actions="x" onOpenChange={() => undefined} />);

    expect(withCallback).toBe(plain);
  });
});
