// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  applyBoardMove,
  Board,
  notionMessages,
  SortableHandle,
  type BoardColumnData,
  type BoardMove,
  type BoardProps,
} from "../../src/index.js";

const COLUMN_WIDTH = 300;
const CARD_HEIGHT = 40;
const HEADER_HEIGHT = 40;

// happy-dom has no layout: a column's list and its cards get rects by their place on the board.
beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const column = this.closest('[data-slot="board-column"]');
    const columnIndex = column?.parentElement ? [...column.parentElement.children].indexOf(column) : 0;
    const x = columnIndex * COLUMN_WIDTH;
    const card = this.closest('[data-slot="board-card"]');
    if (card?.parentElement) {
      const index = [...card.parentElement.children].indexOf(card);
      return DOMRect.fromRect({ x, y: HEADER_HEIGHT + index * CARD_HEIGHT, width: COLUMN_WIDTH - 20, height: CARD_HEIGHT });
    }
    const list = column?.querySelector('[data-slot="board-column-list"]');
    const rows = Math.max(list?.children.length ?? 1, 1);
    return DOMRect.fromRect({ x, y: HEADER_HEIGHT, width: COLUMN_WIDTH - 20, height: rows * CARD_HEIGHT });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const COLUMNS: readonly BoardColumnData[] = [
  { id: "backlog", label: "Backlog", items: ["a", "b", "c"] },
  { id: "next", label: "Next", items: ["d"] },
  { id: "done", label: "Done", items: [] },
];

function renderBoard(props: Partial<BoardProps> = {}) {
  const onMove = vi.fn<(move: BoardMove) => void>();
  const view = render(
    <Board
      label="Plan"
      columns={COLUMNS}
      onMove={onMove}
      holdDelay={10}
      getItemLabel={(id) => `Card ${id.toUpperCase()}`}
      renderCard={(id) => <span>{id}</span>}
      {...props}
    />,
  );
  return { ...view, onMove };
}

// A board that applies its moves, as an app does.
function StatefulBoard({ initial, onMove }: { initial: readonly BoardColumnData[]; onMove: (move: BoardMove) => void }) {
  const [columns, setColumns] = useState(initial);
  return (
    <Board
      label="Plan"
      columns={columns}
      holdDelay={10}
      renderCard={(id) => <span>{id}</span>}
      onMove={(move) => {
        onMove(move);
        const next = applyBoardMove(Object.fromEntries(columns.map((column) => [column.id, column.items])), move);
        setColumns(columns.map((column) => ({ ...column, items: next[column.id] ?? [] })));
      }}
    />
  );
}

function getCard(id: string): HTMLElement {
  const card = document.querySelector<HTMLElement>(`[data-slot="board-card"][data-id="${id}"]`);
  if (!card) throw new Error(`getCard failed: no card ${id}`);
  return card;
}

function readColumns(): Record<string, string[]> {
  return Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('[data-slot="board-column"]')].map((column) => [
      column.dataset["column"] ?? "",
      [...column.querySelectorAll<HTMLElement>('[data-slot="board-card"]')].map((card) => card.dataset["id"] ?? ""),
    ]),
  );
}

// The keyboard sensor listens for the moving keys from the next task on, so each press waits a tick.
async function pressKey(target: HTMLElement, code: string) {
  await act(async () => {
    fireEvent.keyDown(target, { code, key: code });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function pressKeys(target: () => HTMLElement, codes: readonly string[]) {
  for (const code of codes) await pressKey(target(), code);
}

// A mouse press held past the board's `holdDelay` (10 ms in these tests), so the card lifts.
async function holdMouse(target: HTMLElement, x: number, y: number) {
  await act(async () => {
    fireEvent.mouseDown(target, { button: 0, clientX: x, clientY: y });
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

async function moveMouse(x: number, y: number) {
  await act(async () => {
    fireEvent.mouseMove(document, { clientX: x, clientY: y });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function releaseMouse(x: number, y: number) {
  await act(async () => {
    fireEvent.mouseUp(document, { button: 0, clientX: x, clientY: y });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function getLiveRegionText(): string {
  return [...document.querySelectorAll('[role="status"]')].map((node) => node.textContent).join(" ");
}

describe("Board", () => {
  it("renders a labelled board of columns with headings, counts and labelled lists", () => {
    renderBoard();
    const board = screen.getByRole("group", { name: "Plan" });

    expect([board.dataset["slot"], board.dataset["layout"]]).toEqual(["board", "scroll"]);
    expect(screen.getByRole("list", { name: "Backlog" }).dataset["slot"]).toBe("board-column-list");
    expect(readColumns()).toEqual({ backlog: ["a", "b", "c"], next: ["d"], done: [] });
    expect(
      [...document.querySelectorAll('[data-slot="board-column-count"]')].map((node) => node.textContent),
    ).toEqual(["3", "1", "0"]);
  });

  it("shows the empty text in a column without cards, the built-in one by default", () => {
    renderBoard();
    expect(document.querySelector('[data-slot="board-column-empty"]')?.textContent).toBe(notionMessages.en.board.empty);
    cleanup();
    renderBoard({ emptyText: "Nothing here" });
    expect(document.querySelector('[data-slot="board-column-empty"]')?.textContent).toBe("Nothing here");
  });

  it("makes each card a focusable list item described by the instructions", () => {
    renderBoard({ instructions: "Hold to move" });
    const card = getCard("a");
    const describedBy = card.getAttribute("aria-describedby") ?? "";

    expect([card.getAttribute("role"), card.tabIndex]).toEqual(["listitem", 0]);
    expect(document.getElementById(describedBy)?.textContent).toBe("Hold to move");
  });

  it("moves a card down inside its column from the keyboard", async () => {
    const { onMove } = renderBoard();
    await pressKeys(() => getCard("a"), ["Space", "ArrowDown", "ArrowDown", "Space"]);

    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "backlog", fromIndex: 0, toIndex: 2 }]]);
  });

  it("moves a card to the next column at the same place, clamped to the column's end", async () => {
    const { onMove } = renderBoard();
    await pressKeys(() => getCard("c"), ["Space", "ArrowRight"]);

    expect(readColumns()).toEqual({ backlog: ["a", "b"], next: ["d", "c"], done: [] });
    await pressKey(getCard("c"), "Space");
    expect(onMove.mock.calls).toEqual([[{ id: "c", fromColumn: "backlog", toColumn: "next", fromIndex: 2, toIndex: 1 }]]);
  });

  it("lands a card in an empty column and moves it on inside the new column", async () => {
    const onMove = vi.fn<(move: BoardMove) => void>();
    render(<StatefulBoard initial={COLUMNS} onMove={onMove} />);
    await pressKeys(() => getCard("a"), ["Space", "ArrowRight", "ArrowDown", "Space"]);

    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "next", fromIndex: 0, toIndex: 1 }]]);
    expect(readColumns()).toEqual({ backlog: ["b", "c"], next: ["d", "a"], done: [] });

    await pressKeys(() => getCard("b"), ["Space", "ArrowRight", "ArrowRight", "Space"]);
    expect(onMove.mock.calls[1]).toEqual([{ id: "b", fromColumn: "backlog", toColumn: "done", fromIndex: 0, toIndex: 0 }]);
    expect(readColumns()).toEqual({ backlog: ["c"], next: ["d", "a"], done: ["b"] });
  });

  it("moves a card up and back to the left column from the keyboard, and ignores other keys and the edges", async () => {
    const { onMove } = renderBoard();
    await pressKeys(() => getCard("c"), ["Space", "KeyA", "ArrowUp", "ArrowRight", "ArrowLeft", "ArrowLeft", "ArrowUp", "ArrowUp", "ArrowUp", "Space"]);

    expect(onMove.mock.calls).toEqual([[{ id: "c", fromColumn: "backlog", toColumn: "backlog", fromIndex: 2, toIndex: 0 }]]);
  });

  it("moves a card to another column by mouse, showing it there during the drag", async () => {
    const onDragEnd = vi.fn();
    const { onMove } = renderBoard({ onDragEnd });
    await holdMouse(getCard("b"), 10, HEADER_HEIGHT + CARD_HEIGHT + 10);
    await moveMouse(COLUMN_WIDTH + 10, HEADER_HEIGHT + 30);
    await moveMouse(COLUMN_WIDTH + 12, HEADER_HEIGHT + 32);

    expect(readColumns()["next"]).toContain("b");
    expect(document.querySelector('[data-slot="board-card-overlay"]')?.textContent).toBe("b");
    expect(screen.getByRole("group", { name: "Plan" }).hasAttribute("data-sorting")).toBe(true);
    await releaseMouse(COLUMN_WIDTH + 12, HEADER_HEIGHT + 32);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0]?.[0]).toMatchObject({ id: "b", fromColumn: "backlog", toColumn: "next", fromIndex: 1 });
  });

  it("drops a card into an empty column by mouse", async () => {
    const { onMove } = renderBoard();
    await holdMouse(getCard("a"), 10, HEADER_HEIGHT + 10);
    await moveMouse(2 * COLUMN_WIDTH + 10, HEADER_HEIGHT + 10);
    await moveMouse(2 * COLUMN_WIDTH + 12, HEADER_HEIGHT + 12);
    await releaseMouse(2 * COLUMN_WIDTH + 12, HEADER_HEIGHT + 12);

    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "done", fromIndex: 0, toIndex: 0 }]]);
  });

  it("puts a card back when the mouse lets go over nothing", async () => {
    const onDragEnd = vi.fn();
    const { onMove } = renderBoard({ onDragEnd });
    await holdMouse(getCard("a"), 10, HEADER_HEIGHT + 10);
    await moveMouse(10 * COLUMN_WIDTH, 2000);
    await releaseMouse(10 * COLUMN_WIDTH, 2000);

    expect(onMove).not.toHaveBeenCalled();
    expect(readColumns()).toEqual({ backlog: ["a", "b", "c"], next: ["d"], done: [] });
  });

  it("skips a column whose accepts refuses the card and never moves a card into it", async () => {
    const accepts = vi.fn((id: string, fromColumn: string) => !(id === "a" && fromColumn === "backlog"));
    const columns = COLUMNS.map((column) => (column.id === "next" ? { ...column, accepts } : column));
    const { onMove } = renderBoard({ columns });
    await pressKeys(() => getCard("a"), ["Space", "ArrowRight"]);

    expect(document.querySelector('[data-column="next"][data-slot="board-column"]')?.hasAttribute("data-refusing")).toBe(true);
    expect(readColumns()).toEqual({ backlog: ["b", "c"], next: ["d"], done: ["a"] });
    await pressKey(getCard("a"), "Space");
    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "done", fromIndex: 0, toIndex: 0 }]]);
    expect(accepts).toHaveBeenCalledWith("a", "backlog");
  });

  it("stays put when no column on that side takes the card", async () => {
    const columns = COLUMNS.map((column) => (column.id === "backlog" ? column : { ...column, accepts: () => false }));
    const { onMove } = renderBoard({ columns });
    await pressKeys(() => getCard("a"), ["Space", "ArrowRight", "ArrowLeft", "Space"]);

    expect(onMove).not.toHaveBeenCalled();
    expect(readColumns()).toEqual({ backlog: ["a", "b", "c"], next: ["d"], done: [] });
  });

  it("keeps a read-only column's cards in place and lands nothing in it", async () => {
    const columns = COLUMNS.map((column) => (column.id === "next" ? { ...column, disabled: true } : column));
    const { onMove } = renderBoard({ columns });
    const card = getCard("d");

    expect([card.hasAttribute("data-disabled"), card.hasAttribute("aria-describedby")]).toEqual([true, false]);
    await pressKeys(() => getCard("a"), ["Space", "ArrowRight", "Space"]);
    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "done", fromIndex: 0, toIndex: 0 }]]);
  });

  it("lifts no card on a disabled board", async () => {
    const { onMove } = renderBoard({ disabled: true });
    await pressKeys(() => getCard("a"), ["Space", "ArrowDown", "Space"]);

    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Plan" }).hasAttribute("data-disabled")).toBe(true);
  });

  it("puts the card back on Escape and reports the drag", async () => {
    const onDragStart = vi.fn();
    const onDragEnd = vi.fn();
    const onDragCancel = vi.fn();
    const { onMove } = renderBoard({ onDragStart, onDragEnd, onDragCancel });
    await pressKeys(() => getCard("a"), ["Space", "ArrowRight", "Escape"]);

    expect(readColumns()).toEqual({ backlog: ["a", "b", "c"], next: ["d"], done: [] });
    expect([onMove.mock.calls, onDragStart.mock.calls, onDragCancel.mock.calls]).toEqual([[], [["a"]], [["a"]]]);
    expect(getLiveRegionText()).toContain("Cancelled. Card A is back in Backlog.");

    await pressKeys(() => getCard("b"), ["Space", "Space"]);
    expect(onDragEnd.mock.calls).toEqual([["b", null]]);
  });

  it("names the target column in the announcements", async () => {
    renderBoard();
    await pressKey(getCard("c"), "Space");
    expect(getLiveRegionText()).toContain("Picked up Card C in Backlog, position 3 of 3.");

    await pressKey(getCard("c"), "ArrowRight");
    expect(getLiveRegionText()).toContain("Card C moved to Next, position 2 of 2.");

    await pressKey(getCard("c"), "Space");
    expect(getLiveRegionText()).toContain("Dropped Card C in Next at position 2 of 2.");
  });

  it("takes the app's announcements and names the origin column on a cancel", async () => {
    renderBoard({ announcements: { cancelled: "{item} stays in {column}" } });
    await pressKeys(() => getCard("a"), ["Space", "Escape"]);

    expect(getLiveRegionText()).toContain("Card A stays in Backlog");
  });

  it("drags only by the handle in handle mode", async () => {
    const { onMove } = renderBoard({
      dragBy: "handle",
      renderCard: (id) => (
        <>
          <SortableHandle />
          {id}
        </>
      ),
    });
    const handle = getCard("a").querySelector<HTMLElement>('[data-slot="sortable-handle"]');
    if (!handle) throw new Error("no handle");

    expect(getCard("a").hasAttribute("tabindex")).toBe(false);
    await pressKeys(() => handle, ["Space", "ArrowDown", "Space"]);
    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "backlog", fromIndex: 0, toIndex: 1 }]]);
  });

  it("stacks the columns below md in stack layout and keeps its own scroller in scroll layout", () => {
    renderBoard({ layout: "stack" });
    const board = screen.getByRole("group", { name: "Plan" });

    expect(board.className).toContain("flex-col");
    expect(board.className).toContain("md:overflow-x-auto");
    cleanup();
    renderBoard();
    expect(screen.getByRole("group", { name: "Plan" }).className).toContain("overflow-x-auto");
  });

  it("renders the column footer under the cards", () => {
    renderBoard({ renderColumnFooter: (columnId) => <button type="button">Add to {columnId}</button> });
    expect(screen.getByRole("button", { name: "Add to done" }).closest('[data-slot="board-column"]')?.getAttribute("data-column")).toBe("done");
  });
});

describe("applyBoardMove", () => {
  const order = { backlog: ["a", "b", "c"], next: ["d"] };

  it("moves a card to another column at its index without changing the input", () => {
    expect(applyBoardMove(order, { id: "b", fromColumn: "backlog", toColumn: "next", fromIndex: 1, toIndex: 0 })).toEqual({
      backlog: ["a", "c"],
      next: ["b", "d"],
    });
    expect(order).toEqual({ backlog: ["a", "b", "c"], next: ["d"] });
  });

  it("moves a card inside its column", () => {
    expect(applyBoardMove(order, { id: "a", fromColumn: "backlog", toColumn: "backlog", fromIndex: 0, toIndex: 2 })).toEqual({
      backlog: ["b", "c", "a"],
      next: ["d"],
    });
  });

  it("clamps the index to the column's end", () => {
    expect(applyBoardMove(order, { id: "a", fromColumn: "backlog", toColumn: "next", fromIndex: 0, toIndex: 9 })["next"]).toEqual(["d", "a"]);
  });

  it("returns the order unchanged for a card that is not where the move says or an unknown column", () => {
    expect(applyBoardMove(order, { id: "a", fromColumn: "backlog", toColumn: "next", fromIndex: 1, toIndex: 0 })).toEqual(order);
    expect(applyBoardMove(order, { id: "a", fromColumn: "backlog", toColumn: "gone", fromIndex: 0, toIndex: 0 })).toEqual(order);
  });
});
