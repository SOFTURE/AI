// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  applyBoardColumnsMove,
  applyBoardMove,
  applyBoardSectionMove,
  Board,
  notionMessages,
  SortableHandle,
  type BoardColumnData,
  type BoardMove,
  type BoardProps,
  type BoardSectionMove,
} from "../../src/index.js";

const COLUMN_WIDTH = 300;
const CARD_HEIGHT = 40;
const HEADER_HEIGHT = 40;

const SECTION_TOP = 1000;
const SECTION_HEIGHT = 300;

// The rect of a part inside a section: sections sit one under another, each a 30 px header over its list.
function readSectionRect(element: Element, x: number): DOMRect | null {
  const section = element.closest('[data-slot="board-section"]');
  if (!section?.parentElement) return null;
  const top = SECTION_TOP + [...section.parentElement.children].indexOf(section) * SECTION_HEIGHT;
  const card = element.closest('[data-slot="board-card"]');
  if (card?.parentElement) {
    const index = [...card.parentElement.children].indexOf(card);
    return DOMRect.fromRect({ x, y: top + HEADER_HEIGHT + index * CARD_HEIGHT, width: COLUMN_WIDTH - 20, height: CARD_HEIGHT });
  }
  if (element.closest('[data-slot="board-section-header"]')) return DOMRect.fromRect({ x, y: top, width: COLUMN_WIDTH - 20, height: 30 });
  const rows = Math.max(section.querySelector('[data-slot="board-section-list"]')?.children.length ?? 1, 1);
  return DOMRect.fromRect({ x, y: top + HEADER_HEIGHT, width: COLUMN_WIDTH - 20, height: rows * CARD_HEIGHT });
}

// happy-dom has no layout: a column's list and its cards get rects by their place on the board.
beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const column = this.closest('[data-slot="board-column"]');
    const columnIndex = column?.parentElement ? [...column.parentElement.children].indexOf(column) : 0;
    const x = columnIndex * COLUMN_WIDTH;
    // A column of sections runs the whole height of the board.
    if (this === column && column.querySelector('[data-slot="board-column-sections"]')) return DOMRect.fromRect({ x, y: 0, width: COLUMN_WIDTH - 20, height: 5000 });
    const sectionRect = readSectionRect(this, x);
    if (sectionRect) return sectionRect;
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
        setColumns(applyBoardColumnsMove(columns, move));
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

// The mouse sensor swallows clicks for 50 ms after a release; waiting them out keeps the next test's clicks.
async function releaseMouse(x: number, y: number) {
  await act(async () => {
    fireEvent.mouseUp(document, { button: 0, clientX: x, clientY: y });
    await new Promise((resolve) => setTimeout(resolve, 60));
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

  it.each([
    ["a read-only column", { disabled: true }],
    ["a column whose accepts refuses the card", { accepts: () => false }],
  ])("cancels a drop released over %s after passing a card of the card's own column", async (_name, refusal) => {
    const onDragEnd = vi.fn();
    const columns = COLUMNS.map((column) => (column.id === "next" ? { ...column, ...refusal } : column));
    const { onMove } = renderBoard({ columns, onDragEnd });
    await holdMouse(getCard("b"), 10, HEADER_HEIGHT + CARD_HEIGHT + 10);
    await moveMouse(10, HEADER_HEIGHT + 5);
    await moveMouse(12, HEADER_HEIGHT + 7);
    await moveMouse(COLUMN_WIDTH + 10, HEADER_HEIGHT + 10);
    await moveMouse(COLUMN_WIDTH + 12, HEADER_HEIGHT + 12);
    await releaseMouse(COLUMN_WIDTH + 12, HEADER_HEIGHT + 12);

    expect(onMove).not.toHaveBeenCalled();
    expect(onDragEnd.mock.calls).toEqual([["b", null]]);
    expect(readColumns()).toEqual({ backlog: ["a", "b", "c"], next: ["d"], done: [] });
    expect(getLiveRegionText()).toContain("Cancelled. Card B is back in Backlog.");
  });

  it("keeps the last place shown for a drop released in the gap between columns", async () => {
    const { onMove } = renderBoard({ columns: COLUMNS.map((column) => (column.id === "next" ? { ...column, disabled: true } : column)) });
    await holdMouse(getCard("b"), 10, HEADER_HEIGHT + CARD_HEIGHT + 10);
    await moveMouse(10, HEADER_HEIGHT + 5);
    await moveMouse(12, HEADER_HEIGHT + 7);
    await moveMouse(COLUMN_WIDTH - 10, HEADER_HEIGHT + 7);
    await releaseMouse(COLUMN_WIDTH - 10, HEADER_HEIGHT + 7);

    expect(onMove.mock.calls).toEqual([[{ id: "b", fromColumn: "backlog", toColumn: "backlog", fromIndex: 1, toIndex: 0 }]]);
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

const SECTIONED: readonly BoardColumnData[] = [
  { id: "backlog", label: "Backlog", items: ["a", "b"] },
  {
    id: "next",
    label: "Next",
    sections: [
      { id: "p1", label: "Plan one", header: <span>Plan one 1/2</span>, items: ["d", "e"], isOpenInitially: true },
      { id: "p2", label: "Plan two", header: <a href="/plans/2">Plan two</a>, items: ["f"] },
      { id: "p3", label: "Plan three", header: <span>Plan three</span>, items: ["g"], isOpenInitially: true },
    ],
  },
  { id: "done", label: "Done", items: [] },
];

function getSection(id: string): HTMLElement {
  const section = document.querySelector<HTMLElement>(`[data-slot="board-section"][data-section="${id}"]`);
  if (!section) throw new Error(`getSection failed: no section ${id}`);
  return section;
}

function getToggle(id: string): HTMLElement {
  const toggle = getSection(id).querySelector<HTMLElement>('[data-slot="board-section-toggle"]');
  if (!toggle) throw new Error(`getToggle failed: no toggle in ${id}`);
  return toggle;
}

describe("Board sections", () => {
  it("renders sections folded by default with the app's header, and counts every card of the column", () => {
    renderBoard({ columns: SECTIONED });

    expect(getToggle("p1").getAttribute("aria-expanded")).toBe("true");
    expect([getToggle("p2").getAttribute("aria-expanded"), getToggle("p2").getAttribute("aria-label")]).toEqual(["false", "Plan two"]);
    expect(screen.getByRole("link", { name: "Plan two" }).closest('[data-slot="board-section-title"]')).not.toBeNull();
    expect(screen.getByRole("list", { name: "Plan one" }).dataset["slot"]).toBe("board-section-list");
    expect(getToggle("p1").getAttribute("aria-controls")).toBe(screen.getByRole("list", { name: "Plan one" }).id);
    expect(readColumns()).toEqual({ backlog: ["a", "b"], next: ["d", "e", "g"], done: [] });
    expect([...document.querySelectorAll('[data-slot="board-column-count"]')].map((node) => node.textContent)).toEqual(["2", "4", "0"]);
    expect(screen.getByRole("group", { name: "Next" }).dataset["slot"]).toBe("board-column-sections");
  });

  it("folds and opens a section by its button and by its header's free space, never by a control inside it", () => {
    renderBoard({ columns: SECTIONED });
    fireEvent.click(getToggle("p2"));
    expect([getSection("p2").hasAttribute("data-open"), readColumns()["next"]]).toEqual([true, ["d", "e", "f", "g"]]);

    fireEvent.click(screen.getByRole("link", { name: "Plan two" }));
    expect(getSection("p2").hasAttribute("data-open")).toBe(true);
    const title = getSection("p1").querySelector<HTMLElement>('[data-slot="board-section-title"] span');
    if (!title) throw new Error("no title");
    fireEvent.click(title);
    expect([getSection("p1").hasAttribute("data-open"), getToggle("p1").getAttribute("aria-controls")]).toEqual([false, null]);
  });

  it("shows the empty text in an open section without cards", () => {
    const columns: BoardColumnData[] = [
      { id: "next", label: "Next", sections: [{ id: "p1", label: "Plan one", header: "Plan one", items: [], isOpenInitially: true }] },
    ];
    renderBoard({ columns });
    expect(getSection("p1").querySelector('[data-slot="board-column-empty"]')?.textContent).toBe(notionMessages.en.board.empty);
  });

  it("moves a card down across the column's open sections, skipping a folded one, and reports the sections", async () => {
    const { onMove } = renderBoard({ columns: SECTIONED });
    await pressKeys(() => getCard("e"), ["Space", "ArrowDown"]);

    expect(readColumns()["next"]).toEqual(["d", "e", "g"]);
    expect(getSection("p3").textContent).toContain("e");
    expect(getLiveRegionText()).toContain("Card E moved to Plan three in Next, position 1 of 2.");
    await pressKey(getCard("e"), "Space");
    expect(onMove.mock.calls).toEqual([
      [{ id: "e", fromColumn: "next", toColumn: "next", fromIndex: 1, toIndex: 0, fromSection: "p1", toSection: "p3" }],
    ]);
    expect(getLiveRegionText()).toContain("Dropped Card E in Plan three, Next, at position 1 of 2.");
  });

  it("moves a card up to the end of the previous open section and names the section on pick-up", async () => {
    const { onMove } = renderBoard({ columns: SECTIONED });
    await pressKey(getCard("g"), "Space");
    expect(getLiveRegionText()).toContain("Picked up Card G in Plan three, Next, position 1 of 1.");

    await pressKeys(() => getCard("g"), ["ArrowUp", "ArrowUp", "Space"]);
    expect(onMove.mock.calls).toEqual([
      [{ id: "g", fromColumn: "next", toColumn: "next", fromIndex: 0, toIndex: 1, fromSection: "p3", toSection: "p1" }],
    ]);
  });

  it("moves a card into a sectioned column at the same place counted over its open cards", async () => {
    const { onMove } = renderBoard({ columns: SECTIONED });
    await pressKeys(() => getCard("b"), ["Space", "ArrowRight"]);

    expect(readColumns()["next"]).toEqual(["d", "b", "e", "g"]);
    await pressKey(getCard("b"), "Space");
    expect(onMove.mock.calls).toEqual([[{ id: "b", fromColumn: "backlog", toColumn: "next", fromIndex: 1, toIndex: 1, toSection: "p1" }]]);
  });

  it("lands at the end of the last open section when the place is past the column's open cards", async () => {
    const onMove = vi.fn<(move: BoardMove) => void>();
    const columns: BoardColumnData[] = [
      { id: "backlog", label: "Backlog", items: ["a", "b", "c"] },
      { id: "next", label: "Next", sections: [{ id: "p1", label: "Plan one", header: "Plan one", items: ["d"], isOpenInitially: true }] },
    ];
    render(<StatefulBoard initial={columns} onMove={onMove} />);
    await pressKeys(() => getCard("c"), ["Space", "ArrowRight", "Space"]);

    expect(onMove.mock.calls).toEqual([[{ id: "c", fromColumn: "backlog", toColumn: "next", fromIndex: 2, toIndex: 1, toSection: "p1" }]]);
    expect(readColumns()).toEqual({ backlog: ["a", "b"], next: ["d", "c"] });
  });

  it("moves a card out of a section back to a column of cards", async () => {
    const onMove = vi.fn<(move: BoardMove) => void>();
    render(<StatefulBoard initial={SECTIONED} onMove={onMove} />);
    await pressKeys(() => getCard("d"), ["Space", "ArrowLeft", "Space"]);

    expect(onMove.mock.calls).toEqual([[{ id: "d", fromColumn: "next", toColumn: "backlog", fromIndex: 0, toIndex: 0, fromSection: "p1" }]]);
    expect(readColumns()).toEqual({ backlog: ["d", "a", "b"], next: ["e", "g"], done: [] });
  });

  it("skips a column whose sections are all folded, a hidden column and a column the page hides", async () => {
    const folded: BoardColumnData[] = [
      { id: "backlog", label: "Backlog", items: ["a"] },
      { id: "next", label: "Next", sections: [{ id: "p1", label: "Plan one", header: "Plan one", items: ["d"] }] },
      { id: "later", label: "Later", items: [], hidden: true },
      { id: "styled", label: "Styled", items: [] },
      { id: "done", label: "Done", items: [] },
    ];
    const { onMove } = renderBoard({ columns: folded, columnClassName: "board-test-column" });
    const styled = document.querySelector<HTMLElement>('[data-column="styled"][data-slot="board-column"]');
    if (!styled) throw new Error("no styled column");
    styled.style.display = "none";

    expect(document.querySelector('[data-column="later"]')).toBeNull();
    await pressKeys(() => getCard("a"), ["Space", "ArrowRight", "Space"]);
    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "done", fromIndex: 0, toIndex: 0 }]]);
  });

  it("drops a card on a folded section's header at the section's end, lighting the header meanwhile", async () => {
    const { onMove } = renderBoard({ columns: SECTIONED });
    const headerY = SECTION_TOP + SECTION_HEIGHT + 10;
    await holdMouse(getCard("a"), 10, HEADER_HEIGHT + 10);
    await moveMouse(COLUMN_WIDTH + 10, headerY);
    await moveMouse(COLUMN_WIDTH + 12, headerY + 2);

    const header = getSection("p2").querySelector('[data-slot="board-section-header"]');
    expect([header?.hasAttribute("data-over"), readColumns()["backlog"]]).toEqual([true, ["a", "b"]]);
    await releaseMouse(COLUMN_WIDTH + 12, headerY + 2);
    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "next", fromIndex: 0, toIndex: 1, toSection: "p2" }]]);
    expect(header?.hasAttribute("data-over")).toBe(false);
    expect(getLiveRegionText()).toContain("Dropped Card A in Plan two, Next, at position 2 of 2.");
  });

  it("drops a card on its own open section's header at the section's end", async () => {
    const { onMove } = renderBoard({ columns: SECTIONED });
    const headerY = SECTION_TOP + 10;
    await holdMouse(getCard("d"), COLUMN_WIDTH + 10, SECTION_TOP + HEADER_HEIGHT + 10);
    await moveMouse(COLUMN_WIDTH + 10, headerY);
    await moveMouse(COLUMN_WIDTH + 12, headerY + 2);
    await releaseMouse(COLUMN_WIDTH + 12, headerY + 2);

    expect(onMove.mock.calls).toEqual([
      [{ id: "d", fromColumn: "next", toColumn: "next", fromIndex: 0, toIndex: 1, fromSection: "p1", toSection: "p1" }],
    ]);
  });

  it("drops a card on another open section's header at that section's end", async () => {
    const { onMove } = renderBoard({ columns: SECTIONED });
    const headerY = SECTION_TOP + 2 * SECTION_HEIGHT + 10;
    await holdMouse(getCard("a"), 10, HEADER_HEIGHT + 10);
    await moveMouse(COLUMN_WIDTH + 10, headerY);
    await moveMouse(COLUMN_WIDTH + 12, headerY + 2);
    await releaseMouse(COLUMN_WIDTH + 12, headerY + 2);

    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "next", fromIndex: 0, toIndex: 1, toSection: "p3" }]]);
  });

  it("does not light a section header of a column that refuses the card", async () => {
    const columns = SECTIONED.map((column) => (column.id === "next" ? { ...column, accepts: () => false } : column));
    const { onMove } = renderBoard({ columns });
    const headerY = SECTION_TOP + SECTION_HEIGHT + 10;
    await holdMouse(getCard("a"), 10, HEADER_HEIGHT + 10);
    await moveMouse(COLUMN_WIDTH + 10, headerY);
    await moveMouse(COLUMN_WIDTH + 12, headerY + 2);

    expect(getSection("p2").querySelector('[data-slot="board-section-header"]')?.hasAttribute("data-over")).toBe(false);
    await releaseMouse(COLUMN_WIDTH + 12, headerY + 2);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("takes the app's section announcements", async () => {
    renderBoard({ columns: SECTIONED, announcements: { pickedUpInSection: "{item} up from {section} of {column}" } });
    await pressKey(getCard("d"), "Space");
    expect(getLiveRegionText()).toContain("Card D up from Plan one of Next");
  });
});

describe("Board column header and fill layout", () => {
  it("renders the column header slot under the heading, and none when it gives nothing", () => {
    renderBoard({ renderColumnHeader: (columnId) => (columnId === "next" ? <button type="button">Send these</button> : null) });
    const slot = screen.getByRole("button", { name: "Send these" }).closest('[data-slot="board-column-header-slot"]');

    expect(slot?.closest('[data-slot="board-column"]')?.getAttribute("data-column")).toBe("next");
    expect(document.querySelectorAll('[data-slot="board-column-header-slot"]')).toHaveLength(1);
  });

  it("shares the row equally from xl in fill layout, with no scroller", () => {
    renderBoard({ layout: "fill" });
    const board = screen.getByRole("group", { name: "Plan" });
    const column = document.querySelector<HTMLElement>('[data-slot="board-column"]');

    expect([board.dataset["layout"], board.className.includes("overflow-x-auto")]).toEqual(["fill", false]);
    expect(board.className).toContain("xl:flex-row");
    expect(column?.className).toContain("xl:flex-1 xl:basis-0");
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

describe("applyBoardColumnsMove", () => {
  it("moves a card between sections and columns, leaving other columns as they were", () => {
    const moved = applyBoardColumnsMove(SECTIONED, { id: "e", fromColumn: "next", toColumn: "next", fromIndex: 1, toIndex: 0, fromSection: "p1", toSection: "p2" });

    expect(moved[1]?.sections?.map((section) => section.items)).toEqual([["d"], ["e", "f"], ["g"]]);
    expect([moved[0], moved[2]]).toEqual([SECTIONED[0], SECTIONED[2]]);
    expect(moved[0]).toBe(SECTIONED[0]);
    const back = applyBoardColumnsMove(moved, { id: "e", fromColumn: "next", toColumn: "done", fromIndex: 0, toIndex: 0, fromSection: "p2" });
    expect([back[1]?.sections?.[1]?.items, back[2]?.items]).toEqual([["f"], ["e"]]);
  });

  it("returns the columns unchanged for a card that is not where the move says or an unknown section", () => {
    expect(applyBoardColumnsMove(SECTIONED, { id: "d", fromColumn: "next", toColumn: "next", fromIndex: 0, toIndex: 0, fromSection: "p2", toSection: "p1" })).toEqual(SECTIONED);
    expect(applyBoardColumnsMove(SECTIONED, { id: "a", fromColumn: "backlog", toColumn: "next", fromIndex: 0, toIndex: 0, toSection: "gone" })).toEqual(SECTIONED);
  });
});

const MOVABLE: readonly BoardColumnData[] = [
  {
    id: "backlog",
    label: "Backlog",
    sectionsMovable: true,
    sections: [
      { id: "s1", label: "Plan one", header: <span>Plan one</span>, items: ["a", "b"], isOpenInitially: true },
      { id: "s2", label: "Plan two", header: <span>Plan two</span>, items: ["c"] },
    ],
  },
  {
    id: "next",
    label: "Next",
    sectionsMovable: true,
    sections: [{ id: "s3", label: "Plan three", header: <span>Plan three</span>, items: ["d"], isOpenInitially: true }],
  },
  { id: "flat", label: "Flat", items: ["x"] },
  { id: "locked", label: "Locked", sections: [{ id: "s4", label: "Plan four", header: "Plan four", items: ["y"] }] },
  { id: "empty", label: "Empty", sectionsMovable: true, sections: [] },
];

function renderMovable(props: Partial<BoardProps> = {}) {
  const onMoveSection = vi.fn<(move: BoardSectionMove) => void>();
  const view = renderBoard({ columns: MOVABLE, onMoveSection, ...props });
  return { ...view, onMoveSection };
}

// A board that applies its section moves, as an app does.
function StatefulSectionBoard({ initial, onMoveSection }: { initial: readonly BoardColumnData[]; onMoveSection: (move: BoardSectionMove) => void }) {
  const [columns, setColumns] = useState(initial);
  return (
    <Board
      label="Plan"
      columns={columns}
      holdDelay={10}
      renderCard={(id) => <span>{id}</span>}
      onMove={() => undefined}
      onMoveSection={(move) => {
        onMoveSection(move);
        setColumns(applyBoardSectionMove(columns, move));
      }}
    />
  );
}

function getHandle(id: string): HTMLElement {
  const handle = getSection(id).querySelector<HTMLElement>('[data-slot="board-section-handle"]');
  if (!handle) throw new Error(`getHandle failed: no handle in ${id}`);
  return handle;
}

function readSections(): Record<string, string[]> {
  return Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('[data-slot="board-column"]')].map((column) => [
      column.dataset["column"] ?? "",
      [...column.querySelectorAll<HTMLElement>('[data-slot="board-section"]')].map((section) => section.dataset["section"] ?? ""),
    ]),
  );
}

function readRefusing(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="board-column"][data-refusing]')].map((column) => column.dataset["column"] ?? "");
}

describe("Board section cards and moves", () => {
  it("draws plain sections as before and card sections as a surface with inset cards", () => {
    renderBoard({ columns: SECTIONED });
    expect([getSection("p1").className, getSection("p1").hasAttribute("data-variant"), getSection("p1").hasAttribute("style")]).toEqual([
      "flex flex-col gap-1",
      false,
      false,
    ]);
    expect(document.querySelector('[data-slot="board-section-handle"]')).toBeNull();
    cleanup();

    const columns = SECTIONED.map((column) =>
      column.sections ? { ...column, sections: column.sections.map((section) => (section.id === "p3" ? { ...section, variant: "plain" as const } : section)) } : column,
    );
    renderBoard({ columns, sectionVariant: "card" });
    expect([getSection("p1").dataset["variant"], getSection("p1").className]).toEqual(["card", "flex flex-col gap-1 rounded-lg border border-border bg-card p-1"]);
    expect(screen.getByRole("list", { name: "Plan one" }).className).toContain("px-1 pb-1");
    expect([getSection("p3").hasAttribute("data-variant"), screen.getByRole("list", { name: "Plan three" }).className]).toEqual([
      false,
      "flex min-h-8 flex-col gap-1.5",
    ]);
  });

  it("gives a movable section a named handle described by the section instructions, and none elsewhere", () => {
    renderMovable();
    const handle = getHandle("s1");
    const describedBy = handle.getAttribute("aria-describedby") ?? "";

    expect(handle.getAttribute("aria-label")).toBe("Move Plan one");
    expect(document.getElementById(describedBy)?.textContent).toBe(notionMessages.en.board.sectionInstructions);
    expect(getSection("s1").className).toContain("data-[dragging]:border-dashed");
    expect(getSection("s4").querySelector('[data-slot="board-section-handle"]')).toBeNull();
    cleanup();

    renderMovable({ sectionHandleLabel: "Drag {section}", sectionInstructions: "Lift it" });
    expect(getHandle("s3").getAttribute("aria-label")).toBe("Drag Plan three");
    expect(document.getElementById(getHandle("s3").getAttribute("aria-describedby") ?? "")?.textContent).toBe("Lift it");
  });

  it.each([
    ["without onMoveSection", { onMoveSection: undefined }],
    ["on a disabled board", { disabled: true }],
  ])("gives no section a handle %s", (_name, props: Partial<BoardProps>) => {
    renderMovable(props);
    expect([document.querySelector('[data-slot="board-section-handle"]'), document.querySelector("[hidden]")]).toEqual([null, null]);
  });

  it("gives no handle in a read-only column", () => {
    const columns = MOVABLE.map((column) => (column.id === "next" ? { ...column, disabled: true } : column));
    renderMovable({ columns });
    expect([getSection("s3").querySelector('[data-slot="board-section-handle"]'), getHandle("s1").tagName]).toEqual([null, "BUTTON"]);
  });

  it("moves a section down inside its column from the keyboard, announcing each step", async () => {
    const { onMoveSection, onMove } = renderMovable();
    await pressKey(getHandle("s1"), "Space");
    expect(getLiveRegionText()).toContain("Picked up section Plan one in Backlog, position 1 of 2.");
    expect(readRefusing()).toEqual(["flat", "locked"]);

    await pressKeys(() => getHandle("s1"), ["ArrowDown", "ArrowDown"]);
    expect(getLiveRegionText()).toContain("Section Plan one moved to Backlog, position 2 of 2.");
    await pressKey(getHandle("s1"), "Space");

    expect(onMoveSection.mock.calls).toEqual([[{ id: "s1", fromColumn: "backlog", toColumn: "backlog", fromIndex: 0, toIndex: 1 }]]);
    expect(onMove).not.toHaveBeenCalled();
    expect(getLiveRegionText()).toContain("Dropped section Plan one in Backlog at position 2 of 2.");
    expect(readRefusing()).toEqual([]);
  });

  it("moves a section to the next column at the same place and keeps it open there", async () => {
    const onMoveSection = vi.fn<(move: BoardSectionMove) => void>();
    render(<StatefulSectionBoard initial={MOVABLE} onMoveSection={onMoveSection} />);
    await pressKeys(() => getHandle("s1"), ["Space", "ArrowRight"]);
    expect(readSections()["next"]).toEqual(["s1", "s3"]);
    expect(getLiveRegionText()).toContain("Section Plan one moved to Next, position 1 of 2.");
    await pressKey(getHandle("s1"), "Space");

    expect(onMoveSection.mock.calls).toEqual([[{ id: "s1", fromColumn: "backlog", toColumn: "next", fromIndex: 0, toIndex: 0 }]]);
    expect(readSections()).toEqual({ backlog: ["s2"], next: ["s1", "s3"], flat: [], locked: ["s4"], empty: [] });
    expect([getSection("s1").hasAttribute("data-open"), readColumns()["next"]]).toEqual([true, ["a", "b", "d"]]);
  });

  it("skips columns that take no section and lands at the end of an empty column of sections", async () => {
    const { onMoveSection } = renderMovable();
    await pressKeys(() => getHandle("s3"), ["Space", "ArrowRight"]);
    expect(readSections()["empty"]).toEqual(["s3"]);
    await pressKeys(() => getHandle("s3"), ["ArrowRight", "Space"]);

    expect(onMoveSection.mock.calls).toEqual([[{ id: "s3", fromColumn: "next", toColumn: "empty", fromIndex: 0, toIndex: 0 }]]);
  });

  it("refuses a column whose acceptsSection says no and stays put at the board's edges", async () => {
    const acceptsSection = vi.fn((id: string, fromColumn: string) => id !== "s1" || fromColumn !== "backlog");
    const columns = MOVABLE.map((column) => (column.id === "next" || column.id === "empty" ? { ...column, acceptsSection } : column));
    const { onMoveSection } = renderMovable({ columns });
    await pressKeys(() => getHandle("s1"), ["Space", "ArrowRight", "ArrowLeft", "ArrowUp"]);

    expect([readRefusing(), readSections()["backlog"]]).toEqual([["next", "flat", "locked", "empty"], ["s1", "s2"]]);
    expect(acceptsSection).toHaveBeenCalledWith("s1", "backlog");
    await pressKey(getHandle("s1"), "Space");
    expect(onMoveSection).not.toHaveBeenCalled();
    expect(getLiveRegionText()).toContain("Dropped section Plan one in Backlog at position 1 of 2.");
  });

  it("puts a section back on Escape and takes the app's section announcements", async () => {
    const { onMoveSection } = renderMovable({
      announcements: { sectionPickedUp: "Up: {section}", sectionCancelled: "Back: {section} in {column}" },
    });
    await pressKey(getHandle("s1"), "Space");
    expect(getLiveRegionText()).toContain("Up: Plan one");
    await pressKeys(() => getHandle("s1"), ["ArrowRight", "Escape"]);

    expect([readSections()["backlog"], readSections()["next"]]).toEqual([["s1", "s2"], ["s3"]]);
    expect(getLiveRegionText()).toContain("Back: Plan one in Backlog");
    expect(onMoveSection).not.toHaveBeenCalled();
  });

  it("moves a section to another column by the mouse on its handle, with a copy following the pointer", async () => {
    const { onMoveSection } = renderMovable();
    await holdMouse(getHandle("s1"), 10, SECTION_TOP + 10);
    await moveMouse(COLUMN_WIDTH + 10, SECTION_TOP + 10);
    await moveMouse(COLUMN_WIDTH + 12, SECTION_TOP + 12);

    const overlay = document.querySelector('[data-slot="board-section-overlay"]');
    expect([overlay?.textContent, getSection("s1").hasAttribute("data-dragging")]).toEqual(["Plan oneab", true]);
    expect(readSections()["next"]).toContain("s1");
    await releaseMouse(COLUMN_WIDTH + 12, SECTION_TOP + 12);

    expect(onMoveSection.mock.calls).toHaveLength(1);
    expect(onMoveSection.mock.calls[0]?.[0]).toMatchObject({ id: "s1", fromColumn: "backlog", toColumn: "next", fromIndex: 0 });
  });

  it("drops a section by the mouse into a column whose sections are all elsewhere", async () => {
    const { onMoveSection } = renderMovable();
    await holdMouse(getHandle("s3"), COLUMN_WIDTH + 10, SECTION_TOP + 10);
    await moveMouse(4 * COLUMN_WIDTH + 10, SECTION_TOP + 10);
    await moveMouse(4 * COLUMN_WIDTH + 12, SECTION_TOP + 12);
    expect(readSections()["empty"]).toEqual(["s3"]);
    await releaseMouse(4 * COLUMN_WIDTH + 12, SECTION_TOP + 12);

    expect(onMoveSection.mock.calls).toEqual([[{ id: "s3", fromColumn: "next", toColumn: "empty", fromIndex: 0, toIndex: 0 }]]);
  });

  it("cancels a section dropped over a column that takes none", async () => {
    const { onMoveSection } = renderMovable();
    await holdMouse(getHandle("s2"), 10, SECTION_TOP + SECTION_HEIGHT + 10);
    await moveMouse(2 * COLUMN_WIDTH + 10, HEADER_HEIGHT + 10);
    await moveMouse(2 * COLUMN_WIDTH + 12, HEADER_HEIGHT + 12);
    expect(document.querySelector('[data-slot="board-section-overlay"]')?.textContent).toBe("Plan two");
    await releaseMouse(2 * COLUMN_WIDTH + 12, HEADER_HEIGHT + 12);

    expect(onMoveSection).not.toHaveBeenCalled();
    expect(getLiveRegionText()).toContain("Cancelled. Section Plan two is back in Backlog.");
  });

  it("keeps card moves inside movable sections as they were", async () => {
    const { onMove, onMoveSection } = renderMovable();
    await pressKeys(() => getCard("a"), ["Space", "ArrowDown", "Space"]);

    expect(onMove.mock.calls).toEqual([[{ id: "a", fromColumn: "backlog", toColumn: "backlog", fromIndex: 0, toIndex: 1, fromSection: "s1", toSection: "s1" }]]);
    expect(onMoveSection).not.toHaveBeenCalled();
  });
});

const QUEUED: readonly BoardColumnData[] = [
  {
    id: "backlog",
    label: "Backlog",
    sectionsMovable: true,
    sections: [
      { id: "s1", label: "Plan one", header: <span>Plan one</span>, items: ["a", "b"], isOpenInitially: true },
      { id: "s2", label: "Plan two", header: <span>Plan two</span>, items: ["c"] },
    ],
  },
  { id: "queue", label: "Queue", takesSections: true, items: ["x", "y"] },
  { id: "flat", label: "Flat", items: ["z"] },
];

function readSlot(): { column: string; index: number } | null {
  const slot = document.querySelector<HTMLElement>('[data-slot="board-section-slot"]');
  const column = slot?.closest<HTMLElement>('[data-slot="board-column"]');
  if (!slot?.parentElement || !column) return null;
  return { column: column.dataset["column"] ?? "", index: [...slot.parentElement.children].indexOf(slot) };
}

describe("Board section into a column of cards", () => {
  it("moves a section from the keyboard into a column of cards between its cards, announcing its places", async () => {
    const { onMoveSection, onMove } = renderMovable({ columns: QUEUED });
    await pressKey(getHandle("s1"), "Space");
    expect(readRefusing()).toEqual(["flat"]);

    await pressKey(getHandle("s1"), "ArrowRight");
    expect(readSlot()).toEqual({ column: "queue", index: 0 });
    expect(readSections()["backlog"]).toEqual(["s1", "s2"]);
    expect(getLiveRegionText()).toContain("Section Plan one moved to Queue, position 1 of 3.");

    await pressKeys(() => getHandle("s1"), ["ArrowDown", "ArrowDown", "ArrowDown"]);
    expect(readSlot()).toEqual({ column: "queue", index: 2 });
    expect(getLiveRegionText()).toContain("Section Plan one moved to Queue, position 3 of 3.");
    await pressKeys(() => getHandle("s1"), ["ArrowUp", "Space"]);

    expect(onMoveSection.mock.calls).toEqual([[{ id: "s1", fromColumn: "backlog", toColumn: "queue", fromIndex: 0, toIndex: 1 }]]);
    expect(onMove).not.toHaveBeenCalled();
    expect(getLiveRegionText()).toContain("Dropped section Plan one in Queue at position 2 of 3.");
    expect([readSlot(), readRefusing()]).toEqual([null, []]);
  });

  it("lands the section's cards as cards when the app applies the move", async () => {
    const onMoveSection = vi.fn<(move: BoardSectionMove) => void>();
    render(<StatefulSectionBoard initial={QUEUED} onMoveSection={onMoveSection} />);
    await pressKeys(() => getHandle("s1"), ["Space", "ArrowRight", "ArrowDown", "Space"]);

    expect(readSections()).toEqual({ backlog: ["s2"], queue: [], flat: [] });
    expect(readColumns()["queue"]).toEqual(["x", "a", "b", "y"]);
  });

  it("takes a section into an empty column of cards in place of its empty text", async () => {
    const columns = QUEUED.map((column): BoardColumnData => (column.id === "queue" ? { id: "queue", label: "Queue", takesSections: true, items: [] } : column));
    const { onMoveSection } = renderMovable({ columns });
    await pressKeys(() => getHandle("s2"), ["Space", "ArrowRight"]);

    expect(readSlot()).toEqual({ column: "queue", index: 0 });
    expect(document.querySelector('[data-column="queue"] [data-slot="board-column-empty"]')).toBeNull();
    expect(getLiveRegionText()).toContain("Section Plan two moved to Queue, position 1 of 1.");
    await pressKey(getHandle("s2"), "Space");
    expect(onMoveSection.mock.calls).toEqual([[{ id: "s2", fromColumn: "backlog", toColumn: "queue", fromIndex: 1, toIndex: 0 }]]);
  });

  it("takes the section out of a column of sections it passed on its way to a column of cards", async () => {
    const next: BoardColumnData = { id: "next", label: "Next", sectionsMovable: true, sections: [{ id: "s3", label: "Plan three", header: "Plan three", items: ["d"] }] };
    const { onMoveSection } = renderMovable({ columns: [QUEUED[0], next, ...QUEUED.slice(1)].filter((column) => column !== undefined) });
    await pressKeys(() => getHandle("s1"), ["Space", "ArrowRight"]);
    expect(readSections()["next"]).toEqual(["s1", "s3"]);

    await pressKey(getHandle("s1"), "ArrowRight");
    expect([readSections()["backlog"], readSections()["next"], readSlot()]).toEqual([["s1", "s2"], ["s3"], { column: "queue", index: 0 }]);
    await pressKey(getHandle("s1"), "Space");
    expect(onMoveSection.mock.calls).toEqual([[{ id: "s1", fromColumn: "backlog", toColumn: "queue", fromIndex: 0, toIndex: 0 }]]);
  });

  it("goes back to a column of sections from a column of cards and drops there as before", async () => {
    const { onMoveSection } = renderMovable({ columns: QUEUED });
    await pressKeys(() => getHandle("s1"), ["Space", "ArrowRight", "ArrowLeft"]);

    expect([readSlot(), readSections()["backlog"]]).toEqual([null, ["s1", "s2"]]);
    await pressKeys(() => getHandle("s1"), ["ArrowDown", "Space"]);
    expect(onMoveSection.mock.calls).toEqual([[{ id: "s1", fromColumn: "backlog", toColumn: "backlog", fromIndex: 0, toIndex: 1 }]]);
  });

  it("opts a column of cards in by its acceptsSection, which also narrows it", async () => {
    const acceptsSection = vi.fn((id: string) => id === "s2");
    const columns = QUEUED.map((column) => (column.id === "flat" ? { ...column, acceptsSection } : column.id === "queue" ? { ...column, takesSections: false } : column));
    const { onMoveSection } = renderMovable({ columns });
    await pressKeys(() => getHandle("s1"), ["Space", "ArrowRight"]);
    expect([readRefusing(), readSlot()]).toEqual([["queue", "flat"], null]);
    await pressKeys(() => getHandle("s1"), ["Escape"]);

    await pressKeys(() => getHandle("s2"), ["Space", "ArrowRight", "Space"]);
    expect(acceptsSection).toHaveBeenCalledWith("s2", "backlog");
    expect(onMoveSection.mock.calls).toEqual([[{ id: "s2", fromColumn: "backlog", toColumn: "flat", fromIndex: 1, toIndex: 1 }]]);
  });

  it("moves a section into a column of cards by the mouse, showing the slot there", async () => {
    const { onMoveSection } = renderMovable({ columns: QUEUED });
    await holdMouse(getHandle("s1"), 10, SECTION_TOP + 10);
    await moveMouse(COLUMN_WIDTH + 10, HEADER_HEIGHT + 10);
    await moveMouse(COLUMN_WIDTH + 12, HEADER_HEIGHT + 12);

    expect(readSlot()?.column).toBe("queue");
    expect(document.querySelector('[data-slot="board-section-overlay"]')?.textContent).toBe("Plan oneab");
    await releaseMouse(COLUMN_WIDTH + 12, HEADER_HEIGHT + 12);

    expect(onMoveSection.mock.calls).toHaveLength(1);
    expect(onMoveSection.mock.calls[0]?.[0]).toMatchObject({ id: "s1", fromColumn: "backlog", toColumn: "queue", fromIndex: 0 });
    expect(readSlot()).toBeNull();
  });

  it("keeps card drags into and out of a column that takes sections as they were", async () => {
    const { onMove, onMoveSection } = renderMovable({ columns: QUEUED });
    await pressKeys(() => getCard("x"), ["Space", "ArrowLeft", "Space"]);

    expect(onMove.mock.calls).toEqual([[{ id: "x", fromColumn: "queue", toColumn: "backlog", fromIndex: 0, toIndex: 0, toSection: "s1" }]]);
    expect(onMoveSection).not.toHaveBeenCalled();
  });
});

describe("applyBoardSectionMove", () => {
  const columns = [
    { id: "a", sections: [{ id: "s1" }, { id: "s2" }] },
    { id: "b", sections: [{ id: "s3" }] },
    { id: "c", items: ["x"] },
    { id: "d" },
  ];

  it("inserts a section's cards into a column of cards at its index and removes the section", () => {
    const withCards = [
      { id: "a", sections: [{ id: "s1", items: ["p", "q"] }, { id: "s2", items: [] }] },
      { id: "c", items: ["x", "y"] },
      { id: "e", items: [] },
    ];
    const next = applyBoardSectionMove(withCards, { id: "s1", fromColumn: "a", toColumn: "c", fromIndex: 0, toIndex: 1 });
    expect(next).toEqual([
      { id: "a", sections: [{ id: "s2", items: [] }] },
      { id: "c", items: ["x", "p", "q", "y"] },
      { id: "e", items: [] },
    ]);
    expect([next[2], withCards[1]?.items]).toEqual([withCards[2], ["x", "y"]]);
    expect(applyBoardSectionMove(withCards, { id: "s2", fromColumn: "a", toColumn: "c", fromIndex: 1, toIndex: 9 })[1]).toEqual({ id: "c", items: ["x", "y"] });
    expect(applyBoardSectionMove([{ id: "a", sections: [{ id: "s1" }] }, { id: "c", items: ["x"] }], { id: "s1", fromColumn: "a", toColumn: "c", fromIndex: 0, toIndex: -3 })[1]).toEqual({ id: "c", items: ["x"] });
  });

  it("moves a section to another column at its index without changing the input", () => {
    const next = applyBoardSectionMove(columns, { id: "s1", fromColumn: "a", toColumn: "b", fromIndex: 0, toIndex: 5 });
    expect(next.map((column) => column.sections?.map((section) => section.id))).toEqual([["s2"], ["s3", "s1"], undefined, undefined]);
    expect([columns[0]?.sections?.length, next[2]]).toEqual([2, columns[2]]);
  });

  it("moves a section inside its column", () => {
    const next = applyBoardSectionMove(columns, { id: "s1", fromColumn: "a", toColumn: "a", fromIndex: 0, toIndex: 1 });
    expect(next[0]?.sections?.map((section) => section.id)).toEqual(["s2", "s1"]);
  });

  it.each([
    ["a section that is not where the move says", { id: "s2", fromColumn: "a", toColumn: "b", fromIndex: 0, toIndex: 0 }],
    ["a column with neither cards nor sections as the target", { id: "s1", fromColumn: "a", toColumn: "d", fromIndex: 0, toIndex: 0 }],
    ["an unknown column", { id: "s1", fromColumn: "z", toColumn: "b", fromIndex: 0, toIndex: 0 }],
  ])("returns the columns unchanged for %s", (_name, move: BoardSectionMove) => {
    expect(applyBoardSectionMove(columns, move)).toEqual(columns);
  });
});
