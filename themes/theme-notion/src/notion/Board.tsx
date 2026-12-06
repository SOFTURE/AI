"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  getFirstCollision,
  KeyboardCode,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronRight } from "lucide-react";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from "react";

import { en as messages } from "../messages/en.js";
import { cn } from "../lib/utils.js";
import { readBoardListItems as readItems, readBoardListKey } from "../lib/board-lists.js";
import type { BoardMove, BoardSectionMove } from "./board-move.js";
import { ICON_STROKE_WIDTH } from "./icon-stroke.js";
import { SortableHandle, type SortableDragBy } from "./Sortable.js";
import { SortableItemContext, SortableListContext, type SortableItemBinding } from "../lib/sortable-context.js";
import { assignRef, fillAnnouncement, getRowBinding } from "../lib/sortable-helpers.js";

// `plain`: the section is its header over loose cards; `card`: a bordered surface holds its header and its cards.
export type BoardSectionVariant = "plain" | "card";

// One section of a `Board` column: a fold with the app's header over its cards.
export interface BoardSectionData {
  readonly id: string;
  // The section's name as text: the fold button's and the list's accessible name and `{section}` in announcements.
  readonly label: string;
  // What the section's header shows after the fold button (a title, a chip, a count, a link).
  readonly header: ReactNode;
  // The ids of the section's cards in order.
  readonly items: readonly string[];
  // Renders the section open; by default it is folded. Only the first render of the section reads it.
  readonly isOpenInitially?: boolean;
  // How the section is drawn; defaults to the board's `sectionVariant`.
  readonly variant?: BoardSectionVariant;
}

interface BoardColumnBase {
  readonly id: string;
  readonly label: string;
  // Whether a card from another column may land here; without it the column takes every card.
  readonly accepts?: (id: string, fromColumn: string) => boolean;
  // A read-only column: its cards do not lift and no card from another column lands here.
  readonly disabled?: boolean;
  // The column is not rendered, and the keyboard skips it (an app showing one column at a time on a phone).
  readonly hidden?: boolean;
  // A column of sections whose sections move as a whole (with the board's `onMoveSection`) and which takes sections
  // from other such columns.
  readonly sectionsMovable?: boolean;
  // A column of cards that takes a whole section: the section's cards land among its cards as cards. Without it (or an
  // `acceptsSection`) a column of cards takes no section.
  readonly takesSections?: boolean;
  // Whether a section from another column may land here; without it a column with movable sections, or a column of
  // cards with `takesSections`, takes every one. On a column of cards it also opts the column in.
  readonly acceptsSection?: (id: string, fromColumn: string) => boolean;
}

// One column of a `Board`: its id, heading and either the ids of its cards in order, or sections that hold them.
export type BoardColumnData = BoardColumnBase &
  (
    | { readonly items: readonly string[]; readonly sections?: never }
    | { readonly sections: readonly BoardSectionData[]; readonly items?: never }
  );

// What a screen reader hears while a card moves. `{item}` is the card's label, `{column}` the column's heading,
// `{section}` the section's label (the `...InSection` texts, used when the card is in a section), `{position}` and
// `{total}` its place in that column or section.
export interface BoardAnnouncements {
  readonly pickedUp: string;
  readonly moved: string;
  readonly dropped: string;
  readonly cancelled: string;
  readonly pickedUpInSection: string;
  readonly movedInSection: string;
  readonly droppedInSection: string;
  // While a whole section moves: `{section}` is its label, `{position}` and `{total}` its place among the column's
  // sections.
  readonly sectionPickedUp: string;
  readonly sectionMoved: string;
  readonly sectionDropped: string;
  readonly sectionCancelled: string;
}

// `scroll`: the columns sit in a row inside the board's own horizontal scroller; `stack`: below `md` they stack;
// `fill`: from `xl` the columns share the row's width equally, with no scroller, and below `xl` they stack.
export type BoardLayout = "scroll" | "stack" | "fill";

export interface BoardProps extends Omit<ComponentProps<"div">, "children" | "ref" | "onDragStart" | "onDragEnd" | "onDragCancel"> {
  readonly ref?: Ref<HTMLDivElement>;
  // The board's accessible name.
  readonly label: string;
  // The columns in order, each with its cards' ids; the app owns the order.
  readonly columns: readonly BoardColumnData[];
  // Called on a drop that moves a card to another place, section or column.
  readonly onMove: (move: BoardMove) => void;
  // Called on a drop that moves a whole section; without it no section moves.
  readonly onMoveSection?: (move: BoardSectionMove) => void;
  // How sections are drawn unless a section sets its own `variant`.
  readonly sectionVariant?: BoardSectionVariant;
  // The accessible name of a section's drag handle; `{section}` is the section's label.
  readonly sectionHandleLabel?: string;
  // How to move a section from the keyboard, read when a section's handle gets focus.
  readonly sectionInstructions?: string;
  // A card's content; the board wraps it in the card element. It also renders the card that follows the pointer.
  readonly renderCard: (id: string, columnId: string) => ReactNode;
  // Content at the top of a column, under its heading and count (a primary action for the column's cards).
  readonly renderColumnHeader?: (columnId: string) => ReactNode;
  // Content under a column's cards (an "add a card" button).
  readonly renderColumnFooter?: (columnId: string) => ReactNode;
  // The text of a column without cards.
  readonly emptyText?: string;
  readonly dragBy?: SortableDragBy;
  // How long a press holds before the card lifts, in ms; a mouse in `handle` mode starts at once.
  readonly holdDelay?: number;
  // How far the pointer may move during the hold, in px; moving further scrolls instead of lifting.
  readonly tolerance?: number;
  // How to move a card from the keyboard, read when a card (or its handle) gets focus.
  readonly instructions?: string;
  readonly announcements?: Partial<BoardAnnouncements>;
  // A card's name in the announcements; defaults to its id.
  readonly getItemLabel?: (id: string) => string;
  // No card lifts; the cards still render and keep their own handlers.
  readonly disabled?: boolean;
  readonly layout?: BoardLayout;
  readonly columnClassName?: string;
  readonly cardClassName?: string;
  // Called when a card lifts.
  readonly onDragStart?: (id: string) => void;
  // Called on every drop, with the move when the card moved and `null` when it did not.
  readonly onDragEnd?: (id: string, move: BoardMove | null) => void;
  // Called when a drag is cancelled (Escape, or the page lost focus).
  readonly onDragCancel?: (id: string) => void;
}

// The board's order: each list (a column of cards, or a section) with its cards' ids.
type ListOrder = Readonly<Record<string, readonly string[]>>;

// A list of cards on the board: a column without sections, or one section of a column.
interface BoardList {
  readonly key: string;
  readonly column: string;
  readonly section: BoardSectionData | undefined;
  readonly items: readonly string[];
}

interface DragOrigin {
  readonly id: string;
  readonly fromList: string;
  readonly fromIndex: number;
  readonly isKeyboard: boolean;
}

interface Landing {
  readonly list: string;
  readonly index: number;
  readonly total: number;
}

interface DroppableRef {
  readonly list: string;
  readonly isHeader: boolean;
}

// A whole section being moved: its list key (kept through the drag), its id and where it started.
interface SectionDrag {
  readonly key: string;
  readonly id: string;
  readonly fromColumn: string;
  readonly fromIndex: number;
  readonly isKeyboard: boolean;
}

interface SectionLanding {
  readonly column: string;
  readonly index: number;
  readonly total: number;
}

// Where a lifted section would land in a column of cards: the index among its cards where the section's cards start.
interface SectionSlot {
  readonly column: string;
  readonly index: number;
}

// What a lifted section is over: a section of a column, a column's area, or a card of a column of cards.
interface SectionTarget {
  readonly column: string;
  readonly overKey?: string;
  readonly card?: string;
}

// The board's sections: each sectioned column's id with its sections' list keys in order.
type SectionOrder = Readonly<Record<string, readonly string[]>>;

interface Prefixes {
  readonly list: string;
  readonly header: string;
  readonly section: string;
  readonly sections: string;
}

type LandingKind = "pickedUp" | "moved" | "dropped";

const HANDLE_MOUSE_DISTANCE = 4;
// The arrow keys' codes as plain strings, so they compare with `event.code`.
const KEY_DOWN: string = KeyboardCode.Down;
const KEY_UP: string = KeyboardCode.Up;
const KEY_RIGHT: string = KeyboardCode.Right;
const ARROW_KEYS: readonly string[] = [KEY_DOWN, KEY_UP, KeyboardCode.Left, KEY_RIGHT];
// A press on these inside a section's header is the control's own, never the fold's.
const INTERACTIVE_SELECTOR = "a, button, input, select, textarea, label, [role='button'], [role='link']";

const LAYOUT_CLASSES: Readonly<Record<BoardLayout, { board: string; column: string }>> = {
  scroll: { board: "flex-row items-start overflow-x-auto", column: "w-72 shrink-0" },
  stack: { board: "flex-col md:flex-row md:items-start md:overflow-x-auto", column: "w-full md:w-72 md:shrink-0" },
  fill: { board: "flex-col xl:flex-row xl:items-start", column: "w-full xl:w-auto xl:min-w-0 xl:flex-1 xl:basis-0" },
};

const SECTION_VARIANT_CLASSES: Readonly<Record<BoardSectionVariant, string>> = {
  plain: "flex flex-col gap-1",
  card: "flex flex-col gap-1 rounded-lg border border-border bg-card p-1",
};
// A lifted section leaves a dashed slot of its own size, like a card.
const SECTION_DRAGGING_CLASSES =
  "rounded-lg data-[dragging]:border data-[dragging]:border-dashed data-[dragging]:border-border data-[dragging]:bg-transparent data-[dragging]:*:invisible";
const SECTION_OVERLAY_CLASSES = "cursor-grabbing overflow-hidden rounded-lg border border-border bg-accent-strong shadow-menu";

// The lifted card leaves a dashed slot of its own size where it would land; a copy of it follows the pointer.
const CARD_CLASSES =
  "group/sortable-item rounded-md border border-border bg-card px-2.5 py-2 text-ui outline-none touch-manipulation select-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring data-[dragging]:border-dashed data-[dragging]:bg-transparent data-[dragging]:*:invisible";
const OVERLAY_CARD_CLASSES = "cursor-grabbing border-border bg-accent-strong shadow-menu";

// The binding of the copy that follows the pointer: handles and activators inside it render, but drag nothing.
const OVERLAY_BINDING: SortableItemBinding = {
  attributes: {
    role: "button",
    tabIndex: -1,
    "aria-disabled": true,
    "aria-pressed": undefined,
    "aria-roledescription": "",
    "aria-describedby": "",
  },
  listeners: undefined,
  setActivatorNodeRef: () => undefined,
  dragBy: "row",
  isDisabled: false,
};

function toLists(columns: readonly BoardColumnData[]): BoardList[] {
  return columns.flatMap((column): BoardList[] =>
    column.sections
      ? column.sections.map((section) => ({ key: readBoardListKey(column.id, section.id), column: column.id, section, items: section.items }))
      : [{ key: readBoardListKey(column.id, undefined), column: column.id, section: undefined, items: column.items }],
  );
}

function toOrder(lists: readonly BoardList[]): ListOrder {
  return Object.fromEntries(lists.map((list) => [list.key, list.items]));
}

function toSectionOrder(columns: readonly BoardColumnData[]): SectionOrder {
  return Object.fromEntries(
    columns.flatMap((column) => (column.sections ? [[column.id, column.sections.map((section) => readBoardListKey(column.id, section.id))]] : [])),
  );
}

function findSectionColumn(order: SectionOrder, key: string): string | undefined {
  return Object.keys(order).find((column) => order[column]?.includes(key));
}

function isSectionDrag(active: { readonly data: { readonly current?: Readonly<Record<string, unknown>> | undefined } } | null): boolean {
  return active?.data.current?.["kind"] === "section";
}

// A section is open by the reader's last toggle, or by its `isOpenInitially`; a column of cards is always open.
function readOpen(state: Readonly<Record<string, boolean>>, list: BoardList): boolean {
  return list.section === undefined || (state[list.key] ?? list.section.isOpenInitially ?? false);
}

function findList(order: ListOrder, id: string): string | undefined {
  return Object.keys(order).find((list) => order[list]?.includes(id));
}

// A list's droppables carry a per-board prefix, so they never collide with a card's id: the list itself, and the
// header of a section (a drop there lands at the section's end).
function readDroppable(id: UniqueIdentifier, prefixes: Pick<Prefixes, "list" | "header">): DroppableRef | undefined {
  const value = String(id);
  if (value.startsWith(prefixes.list)) return { list: value.slice(prefixes.list.length), isHeader: false };
  if (value.startsWith(prefixes.header)) return { list: value.slice(prefixes.header.length), isHeader: true };
  return undefined;
}

// A column the page does not show (the app hides it with CSS) takes no keyboard move.
type Point = { readonly x: number; readonly y: number };

// Whether a point lies in a box; a column that is not shown has an empty box and holds no point.
function isInside(rect: DOMRect, point: Point): boolean {
  if (rect.width === 0 || rect.height === 0) return false;
  return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
}

function isShown(node: HTMLElement | undefined): boolean {
  return node !== undefined && getComputedStyle(node).display !== "none";
}

// A board of columns whose cards are dragged inside a column and from one column to another: a long press lifts a card
// on a touch screen, a mouse drags it, the keyboard picks it up with Space or Enter, moves it with the up and down
// arrows inside its column and with the left and right arrows to the next column that takes it. A column may hold
// sections that fold; a folded section's cards take no drop and the keyboard skips them. While a card is lifted the
// board shows where it would land; the order stays with the app, which gets `onMove` on the drop.
export function Board({
  label,
  columns,
  onMove,
  onMoveSection,
  sectionVariant = "plain",
  sectionHandleLabel = messages.board.sectionHandle,
  sectionInstructions = messages.board.sectionInstructions,
  renderCard,
  renderColumnHeader,
  renderColumnFooter,
  emptyText = messages.board.empty,
  dragBy = "row",
  holdDelay = 500,
  tolerance = 8,
  instructions = messages.board.instructions,
  announcements,
  getItemLabel = (id) => id,
  disabled = false,
  layout = "scroll",
  columnClassName,
  cardClassName,
  onDragStart,
  onDragEnd,
  onDragCancel,
  ref,
  className,
  ...props
}: BoardProps) {
  const contextId = useId();
  const prefixes: Prefixes = {
    list: `${contextId}:list:`,
    header: `${contextId}:header:`,
    section: `${contextId}:section:`,
    sections: `${contextId}:sections:`,
  };
  const sectionInstructionsId = `${contextId}:section-instructions`;
  const [preview, setPreview] = useState<ListOrder | null>(null);
  const [origin, setOrigin] = useState<DragOrigin | null>(null);
  const [openState, setOpenState] = useState<Readonly<Record<string, boolean>>>({});
  const [overHeader, setOverHeader] = useState<string | null>(null);
  const [sectionPreview, setSectionPreview] = useState<SectionOrder | null>(null);
  const [sectionDrag, setSectionDrag] = useState<SectionDrag | null>(null);
  const lists = toLists(columns);
  const listsByKey = new Map(lists.map((list) => [list.key, list]));
  const order = preview ?? toOrder(lists);
  const orderRef = useRef(order);
  orderRef.current = order;
  const originRef = useRef(origin);
  originRef.current = origin;
  const sectionOrder = sectionPreview ?? toSectionOrder(columns);
  const sectionOrderRef = useRef(sectionOrder);
  sectionOrderRef.current = sectionOrder;
  const sectionDragRef = useRef(sectionDrag);
  sectionDragRef.current = sectionDrag;
  const sectionLanding = useRef<SectionLanding | null>(null);
  // The pointer's last place, read when a section is over a column of cards.
  const sectionPointer = useRef<Point | null>(null);
  const [sectionSlot, setSectionSlot] = useState<SectionSlot | null>(null);
  const sectionSlotRef = useRef(sectionSlot);
  sectionSlotRef.current = sectionSlot;
  const overHeaderRef = useRef(overHeader);
  overHeaderRef.current = overHeader;
  const columnNodes = useRef(new Map<string, HTMLElement>());
  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const keyboardTarget = useRef<UniqueIdentifier | null>(null);
  const movedToNewList = useRef(false);
  const landing = useRef<Landing | null>(null);
  const lastAnnouncement = useRef<string | undefined>(undefined);
  const dropAnnouncement = useRef<string | undefined>(undefined);
  const hold = { delay: holdDelay, tolerance };
  const copy = { ...messages.board, ...announcements };
  const columnsById = new Map(columns.map((column) => [column.id, column]));

  function isOpen(list: BoardList): boolean {
    return readOpen(openState, list);
  }

  function toggleList(list: BoardList) {
    setOpenState((current) => ({ ...current, [list.key]: !readOpen(current, list) }));
  }

  function readColumnOfList(key: string): string {
    return listsByKey.get(key)?.column ?? "";
  }

  // The open lists of a column in order, whose cards the keyboard walks.
  function readOpenLists(column: string): string[] {
    return lists.filter((list) => list.column === column && isOpen(list)).map((list) => list.key);
  }

  // A column takes the lifted card when it is the card's own column, or it is not read-only and its `accepts` agrees.
  function isAccepting(columnId: string, drag: DragOrigin | null): boolean {
    if (!drag || columnId === readColumnOfList(drag.fromList)) return true;
    const column = columnsById.get(columnId);
    if (!column || column.disabled) return false;
    return column.accepts ? column.accepts(drag.id, readColumnOfList(drag.fromList)) : true;
  }

  // Whether a column's sections can be lifted: the board moves sections and the column allows it.
  function isMovingSections(column: BoardColumnData): boolean {
    return onMoveSection !== undefined && !disabled && column.disabled !== true && column.sectionsMovable === true && column.sections !== undefined;
  }

  // Whether a column of cards takes sections: the board moves sections and the column opts in.
  function isTakingSections(column: BoardColumnData): boolean {
    const isOptedIn = column.takesSections === true || column.acceptsSection !== undefined;
    return onMoveSection !== undefined && !disabled && column.disabled !== true && column.sections === undefined && isOptedIn;
  }

  // A column takes the lifted section when it is the section's own column, or its sections move (or, as a column of
  // cards, it takes sections) and `acceptsSection` agrees.
  function isAcceptingSection(columnId: string, drag: SectionDrag | null): boolean {
    if (!drag || columnId === drag.fromColumn) return true;
    const column = columnsById.get(columnId);
    if (!column || !(isMovingSections(column) || isTakingSections(column))) return false;
    return column.acceptsSection ? column.acceptsSection(drag.id, drag.fromColumn) : true;
  }

  function isAcceptingAny(columnId: string): boolean {
    return sectionDragRef.current ? isAcceptingSection(columnId, sectionDragRef.current) : isAccepting(columnId, originRef.current);
  }

  // The section a sortable id names, by its list key.
  function readSectionKey(id: UniqueIdentifier): string | undefined {
    const value = String(id);
    return value.startsWith(prefixes.section) ? value.slice(prefixes.section.length) : undefined;
  }

  // The list a droppable (a list, a section's header or a card) belongs to in the current order.
  function readListOf(id: UniqueIdentifier): string | undefined {
    return readDroppable(id, prefixes)?.list ?? findList(orderRef.current, String(id));
  }

  // The keyboard moves over the board's own order, not the layout: up and down inside the column (across its open
  // sections), left and right to the next shown column that takes the card, at the same place or its end. The
  // collision detection follows the target.
  const coordinateGetter: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
    const { active, over, droppableRects } = context;
    if (!active || !ARROW_KEYS.includes(event.code)) return undefined;
    event.preventDefault();
    const target = isSectionDrag(active)
      ? findSectionKeyboardTarget(event.code, readSectionKey(active.id) ?? "", over?.id)
      : findKeyboardTarget(event.code, String(active.id), over?.id);
    if (target === null) return undefined;
    keyboardTarget.current = target;
    const rect = droppableRects.get(target);
    // Without a measured rect, a one-pixel step still makes the board run its collision detection again.
    return rect ? { x: rect.left, y: rect.top } : { x: currentCoordinates.x, y: currentCoordinates.y + 1 };
  };

  function findKeyboardTarget(code: string, id: string, overId: UniqueIdentifier | undefined): UniqueIdentifier | null {
    const current = orderRef.current;
    const list = findList(current, id) ?? "";
    const column = readColumnOfList(list);
    const items = readItems(current, list);
    const overIndex = items.indexOf(String(overId));
    const position = overIndex >= 0 ? overIndex : items.indexOf(id);
    const openLists = readOpenLists(column);
    if (code === KEY_DOWN || code === KEY_UP) {
      const step = code === KEY_DOWN ? 1 : -1;
      const next = items[position + step];
      if (next !== undefined) return next;
      // Past a section's edge: the next open section's first place, or the previous one's end.
      const neighbour = openLists[openLists.indexOf(list) + step];
      if (neighbour === undefined) return null;
      return (step > 0 ? readItems(current, neighbour)[0] : undefined) ?? `${prefixes.list}${neighbour}`;
    }
    const place = openLists.slice(0, openLists.indexOf(list)).reduce((sum, key) => sum + readItems(current, key).length, position);
    const ids = columns.map((entry) => entry.id);
    const step = code === KEY_RIGHT ? 1 : -1;
    for (let index = ids.indexOf(column) + step; index >= 0 && index < ids.length; index += step) {
      const candidate = ids[index] ?? "";
      const candidateLists = readOpenLists(candidate);
      const last = candidateLists.at(-1);
      if (last === undefined || !isAccepting(candidate, originRef.current) || !isShown(columnNodes.current.get(candidate))) continue;
      const cards = candidateLists.flatMap((key) => readItems(current, key));
      return cards[Math.min(place, cards.length)] ?? `${prefixes.list}${last}`;
    }
    return null;
  }

  // A lifted section moves over the column's sections: up and down to the neighbouring section, left and right to the
  // next shown column that takes it, at the same place or its end. In a column of cards it moves over the places
  // between the cards.
  function findSectionKeyboardTarget(code: string, key: string, overId: UniqueIdentifier | undefined): UniqueIdentifier | null {
    const slot = sectionSlotRef.current;
    if (slot) return findSlotKeyboardTarget(code, slot);
    const current = sectionOrderRef.current;
    const column = findSectionColumn(current, key) ?? "";
    const keys = current[column] ?? [];
    const overIndex = keys.indexOf(readSectionKey(overId ?? "") ?? "");
    const position = overIndex >= 0 ? overIndex : keys.indexOf(key);
    if (code === KEY_DOWN || code === KEY_UP) {
      const next = keys[position + (code === KEY_DOWN ? 1 : -1)];
      return next === undefined ? null : `${prefixes.section}${next}`;
    }
    return findSectionColumnTarget(code, column, position);
  }

  // In a column of cards a place is the card it stands before, or the column's area for its end.
  function findSlotKeyboardTarget(code: string, slot: SectionSlot): UniqueIdentifier | null {
    if (code !== KEY_DOWN && code !== KEY_UP) return findSectionColumnTarget(code, slot.column, slot.index);
    const cards = readItems(orderRef.current, readBoardListKey(slot.column, undefined));
    const next = slot.index + (code === KEY_DOWN ? 1 : -1);
    if (next < 0 || next > cards.length) return null;
    return cards[next] ?? `${prefixes.sections}${slot.column}`;
  }

  // The next shown column to the left or right that takes the lifted section, at the same place or its end.
  function findSectionColumnTarget(code: string, column: string, position: number): UniqueIdentifier | null {
    const current = sectionOrderRef.current;
    const ids = columns.map((entry) => entry.id);
    const step = code === KEY_RIGHT ? 1 : -1;
    for (let index = ids.indexOf(column) + step; index >= 0 && index < ids.length; index += step) {
      const candidate = ids[index] ?? "";
      if (!isAcceptingSection(candidate, sectionDragRef.current) || !isShown(columnNodes.current.get(candidate))) continue;
      const keys = current[candidate];
      const next = keys === undefined ? readItems(orderRef.current, readBoardListKey(candidate, undefined))[position] : keys[position];
      if (next === undefined) return `${prefixes.sections}${candidate}`;
      return keys === undefined ? next : `${prefixes.section}${next}`;
    }
    return null;
  }

  // Whether the pointer is inside a shown column that refuses what is lifted; read by the stable collision detection.
  const isOverRefusingColumn = useRef<(point: Point) => boolean>(() => false);
  isOverRefusingColumn.current = (point) =>
    [...columnNodes.current].some(([column, node]) => !isAcceptingAny(column) && isInside(node.getBoundingClientRect(), point));

  const listPrefix = prefixes.list;
  const headerPrefix = prefixes.header;
  const sectionPrefix = prefixes.section;
  const sectionsPrefix = prefixes.sections;
  const collisionDetection: CollisionDetection = useCallback(
    (allArgs) => {
      sectionPointer.current = allArgs.pointerCoordinates;
      if (allArgs.pointerCoordinates === null && keyboardTarget.current !== null) return [{ id: keyboardTarget.current }];
      // A column that refuses what is lifted is no target, and a drop over it is cancelled, whatever the pointer passed.
      if (allArgs.pointerCoordinates !== null && isOverRefusingColumn.current(allArgs.pointerCoordinates)) return [];
      const isSectionTarget = (entry: { readonly id: UniqueIdentifier }) =>
        String(entry.id).startsWith(sectionPrefix) || String(entry.id).startsWith(sectionsPrefix);
      // A lifted section sees only sections and the columns' section areas; a lifted card never sees them.
      if (isSectionDrag(allArgs.active)) {
        const containers = allArgs.droppableContainers.filter(isSectionTarget);
        const areas = containers.filter((entry) => String(entry.id).startsWith(sectionsPrefix));
        const areaHits = pointerWithin({ ...allArgs, droppableContainers: areas });
        const area = getFirstCollision(areaHits.length > 0 ? areaHits : rectIntersection({ ...allArgs, droppableContainers: areas }), "id");
        if (area === null) return lastOverId.current === null ? [] : [{ id: lastOverId.current }];
        const areaColumn = String(area).slice(sectionsPrefix.length);
        const keys = sectionOrderRef.current[areaColumn];
        // Over a column of cards that takes the section: the card closest to the pointer (not to the tall section),
        // so the place follows the pointer.
        const cards = keys === undefined ? readItems(orderRef.current, readBoardListKey(areaColumn, undefined)) : [];
        const targets =
          keys === undefined
            ? allArgs.droppableContainers.filter((entry) => cards.includes(String(entry.id)))
            : containers.filter((entry) => keys.includes(String(entry.id).slice(sectionPrefix.length)));
        const point = keys === undefined ? allArgs.pointerCoordinates : null;
        const collisionRect = point ? { top: point.y, bottom: point.y, left: point.x, right: point.x, width: 0, height: 0 } : allArgs.collisionRect;
        const overId = (targets.length > 0 ? closestCenter({ ...allArgs, collisionRect, droppableContainers: targets })[0]?.id : undefined) ?? area;
        lastOverId.current = overId;
        return [{ id: overId }];
      }
      const args = { ...allArgs, droppableContainers: allArgs.droppableContainers.filter((entry) => !isSectionTarget(entry)) };
      const pointerHits = pointerWithin(args);
      const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(args);
      let overId = getFirstCollision(hits, "id");
      if (overId !== null) {
        // Over a list with cards: the closest of its cards is the target, so the drop index follows the pointer.
        const droppable = readDroppable(overId, { list: listPrefix, header: headerPrefix });
        const cards = droppable?.isHeader === false ? readItems(orderRef.current, droppable.list) : [];
        if (cards.length > 0) {
          const closest = closestCenter({
            ...args,
            droppableContainers: args.droppableContainers.filter((entry) => cards.includes(String(entry.id))),
          });
          overId = closest[0]?.id ?? overId;
        }
        lastOverId.current = overId;
        return [{ id: overId }];
      }
      // Right after a card changed list the layout moves under the pointer: keep the last target meanwhile.
      if (movedToNewList.current && args.active) lastOverId.current = args.active.id;
      return lastOverId.current === null ? [] : [{ id: lastOverId.current }];
    },
    [listPrefix, headerPrefix, sectionPrefix, sectionsPrefix],
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      movedToNewList.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [preview, sectionPreview]);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: dragBy === "handle" ? { distance: HANDLE_MOUSE_DISTANCE } : hold,
    }),
    useSensor(TouchSensor, { activationConstraint: hold }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );

  function readColumnLabel(column: string): string {
    return columnsById.get(column)?.label ?? column;
  }

  function formatLanding(kind: LandingKind, id: string, place: Landing): string {
    const section = listsByKey.get(place.list)?.section;
    const template = section ? copy[`${kind}InSection`] : copy[kind];
    return fillAnnouncement(template, {
      item: getItemLabel(id),
      column: readColumnLabel(readColumnOfList(place.list)),
      section: section?.label ?? "",
      position: place.index + 1,
      total: place.total,
    });
  }

  function announceOnce(text: string): string | undefined {
    if (text === lastAnnouncement.current) return undefined;
    lastAnnouncement.current = text;
    return text;
  }

  // Where the lifted card started, in the board's order before the drag.
  function readOriginPlace(): Landing {
    const drag = originRef.current;
    const list = drag?.fromList ?? "";
    return { list, index: drag?.fromIndex ?? 0, total: readItems(toOrder(lists), list).length };
  }

  function readSectionLabel(key: string): string {
    return listsByKey.get(key)?.section?.label ?? key;
  }

  function formatSectionLanding(template: string, key: string, place: SectionLanding): string {
    return fillAnnouncement(template, {
      section: readSectionLabel(key),
      column: readColumnLabel(place.column),
      position: place.index + 1,
      total: place.total,
    });
  }

  function readSectionOrigin(): SectionLanding {
    const drag = sectionDragRef.current;
    const column = drag?.fromColumn ?? "";
    return { column, index: drag?.fromIndex ?? 0, total: (toSectionOrder(columns)[column] ?? []).length };
  }

  const liveAnnouncements: Announcements = {
    onDragStart: ({ active }) => {
      if (isSectionDrag(active)) {
        const key = readSectionKey(active.id) ?? "";
        lastAnnouncement.current = formatSectionLanding(copy.sectionMoved, key, readSectionOrigin());
        return formatSectionLanding(copy.sectionPickedUp, key, readSectionOrigin());
      }
      const place = readOriginPlace();
      lastAnnouncement.current = formatLanding("moved", String(active.id), place);
      return formatLanding("pickedUp", String(active.id), place);
    },
    onDragOver: ({ active }) =>
      isSectionDrag(active)
        ? announceOnce(formatSectionLanding(copy.sectionMoved, readSectionKey(active.id) ?? "", sectionLanding.current ?? readSectionOrigin()))
        : announceOnce(formatLanding("moved", String(active.id), landing.current ?? readOriginPlace())),
    onDragEnd: () => dropAnnouncement.current,
    onDragCancel: () => dropAnnouncement.current,
  };

  function lightHeader(list: string | null) {
    if (overHeaderRef.current === list) return;
    overHeaderRef.current = list;
    setOverHeader(list);
  }

  function handleSectionDragStart({ active, activatorEvent }: DragStartEvent) {
    const key = readSectionKey(active.id) ?? "";
    const order = sectionOrderRef.current;
    const fromColumn = findSectionColumn(order, key) ?? "";
    const drag: SectionDrag = {
      key,
      id: listsByKey.get(key)?.section?.id ?? key,
      fromColumn,
      fromIndex: (order[fromColumn] ?? []).indexOf(key),
      isKeyboard: activatorEvent instanceof KeyboardEvent,
    };
    sectionDragRef.current = drag;
    setSectionDrag(drag);
    setSectionPreview(order);
    lastOverId.current = active.id;
    keyboardTarget.current = drag.isKeyboard ? active.id : null;
    sectionLanding.current = null;
  }

  function handleDragStart(event: DragStartEvent) {
    if (isSectionDrag(event.active)) {
      handleSectionDragStart(event);
      return;
    }
    const { active, activatorEvent } = event;
    const id = String(active.id);
    const fromList = findList(orderRef.current, id) ?? "";
    const drag: DragOrigin = {
      id,
      fromList,
      fromIndex: readItems(orderRef.current, fromList).indexOf(id),
      isKeyboard: activatorEvent instanceof KeyboardEvent,
    };
    originRef.current = drag;
    setOrigin(drag);
    setPreview(orderRef.current);
    lastOverId.current = active.id;
    // A keyboard drag starts on the card itself; the copy that follows the pointer is no target of its own.
    keyboardTarget.current = drag.isKeyboard ? active.id : null;
    landing.current = null;
    onDragStart?.(id);
  }

  // What a lifted section is over: a section, a column's area, or a card of a column of cards.
  function readSectionTarget(overId: UniqueIdentifier): SectionTarget | undefined {
    const overKey = readSectionKey(overId);
    if (overKey !== undefined) {
      const column = findSectionColumn(sectionOrderRef.current, overKey);
      return column === undefined ? undefined : { column, overKey };
    }
    const value = String(overId);
    if (value.startsWith(prefixes.sections)) return { column: value.slice(prefixes.sections.length) };
    const list = findList(orderRef.current, value);
    return list === undefined ? undefined : { column: readColumnOfList(list), card: value };
  }

  function placeSectionSlot(slot: SectionSlot | null) {
    const current = sectionSlotRef.current;
    if (current?.column === slot?.column && current?.index === slot?.index) return;
    sectionSlotRef.current = slot;
    setSectionSlot(slot);
  }

  // A section over a column of cards that takes it shows a slot between the cards where its cards would start; the
  // section itself stays in its own column meanwhile.
  function handleSectionOverCards(over: NonNullable<DragOverEvent["over"]>, drag: SectionDrag, target: SectionTarget) {
    if (!isAcceptingSection(target.column, drag)) return;
    const cards = readItems(orderRef.current, readBoardListKey(target.column, undefined));
    // Before or after the card by the pointer's height; a section is tall, so its own top would land it too early.
    const pointer = sectionPointer.current;
    const isBelow = !drag.isKeyboard && pointer !== null && pointer.y > over.rect.top + over.rect.height / 2;
    const index = target.card === undefined ? cards.length : cards.indexOf(target.card) + (isBelow ? 1 : 0);
    if (findSectionColumn(sectionOrderRef.current, drag.key) !== drag.fromColumn) {
      const start = toSectionOrder(columns);
      sectionOrderRef.current = start;
      setSectionPreview(start);
    }
    sectionLanding.current = { column: target.column, index, total: cards.length + 1 };
    placeSectionSlot({ column: target.column, index });
  }

  // A section over another column of sections moves into that column's preview at the place it is over; inside its own
  // column the sortable strategy shows the place.
  function handleSectionDragOver(event: DragOverEvent) {
    const { active, over } = event;
    const drag = sectionDragRef.current;
    if (!over || !drag) return;
    const overTarget = readSectionTarget(over.id);
    if (overTarget === undefined) return;
    if (columnsById.get(overTarget.column)?.sections === undefined) {
      handleSectionOverCards(over, drag, overTarget);
      return;
    }
    placeSectionSlot(null);
    const current = sectionOrderRef.current;
    const overKey = overTarget.overKey;
    const fromColumn = findSectionColumn(current, drag.key);
    const toColumn = overTarget.column;
    if (fromColumn === undefined) return;
    const target = current[toColumn] ?? [];
    if (fromColumn === toColumn) {
      sectionLanding.current = { column: toColumn, index: overKey === undefined ? target.indexOf(drag.key) : target.indexOf(overKey), total: target.length };
      return;
    }
    if (!isAcceptingSection(toColumn, drag)) return;
    const translated = active.rect.current.translated;
    const isBelow = !drag.isKeyboard && translated !== null && translated.top > over.rect.top + over.rect.height / 2;
    const index = overKey === undefined ? target.length : target.indexOf(overKey) + (isBelow ? 1 : 0);
    const next: SectionOrder = {
      ...current,
      [fromColumn]: (current[fromColumn] ?? []).filter((key) => key !== drag.key),
      [toColumn]: [...target.slice(0, index), drag.key, ...target.slice(index)],
    };
    sectionOrderRef.current = next;
    movedToNewList.current = true;
    if (drag.isKeyboard) keyboardTarget.current = active.id;
    sectionLanding.current = { column: toColumn, index, total: target.length + 1 };
    setSectionPreview(next);
  }

  function handleDragOver(event: DragOverEvent) {
    if (isSectionDrag(event.active)) {
      handleSectionDragOver(event);
      return;
    }
    const { active, over } = event;
    const drag = originRef.current;
    if (!over) lightHeader(null);
    if (!over || !drag) return;
    const id = String(active.id);
    const current = orderRef.current;
    const fromList = findList(current, id);
    const toList = readListOf(over.id);
    if (fromList === undefined || toList === undefined) return;
    const droppable = readDroppable(over.id, prefixes);
    const target = readItems(current, toList);
    const isAcceptingTarget = isAccepting(readColumnOfList(toList), drag);
    lightHeader(droppable?.isHeader === true && isAcceptingTarget ? toList : null);
    if (fromList === toList) {
      const index = droppable ? (droppable.isHeader ? target.length - 1 : target.indexOf(id)) : target.indexOf(String(over.id));
      landing.current = { list: toList, index, total: target.length };
      return;
    }
    if (!isAcceptingTarget) return;
    const toEntry = listsByKey.get(toList);
    // A folded section shows no cards: its header lights and the drop lands at its end, the card stays where it is.
    if (toEntry && !isOpen(toEntry)) {
      landing.current = { list: toList, index: target.length, total: target.length + 1 };
      return;
    }
    const translated = active.rect.current.translated;
    const isBelow = !drag.isKeyboard && translated !== null && translated.top > over.rect.top + over.rect.height / 2;
    const index = droppable ? target.length : target.indexOf(String(over.id)) + (isBelow ? 1 : 0);
    const next: ListOrder = {
      ...current,
      [fromList]: readItems(current, fromList).filter((card) => card !== id),
      [toList]: [...target.slice(0, index), id, ...target.slice(index)],
    };
    orderRef.current = next;
    movedToNewList.current = true;
    // The keyboard then stands on the card itself in its new list.
    if (drag.isKeyboard) keyboardTarget.current = active.id;
    landing.current = { list: toList, index, total: target.length + 1 };
    setPreview(next);
  }

  function resetDrag() {
    setPreview(null);
    setOrigin(null);
    setSectionPreview(null);
    setSectionDrag(null);
    sectionDragRef.current = null;
    setSectionSlot(null);
    sectionSlotRef.current = null;
    sectionLanding.current = null;
    lightHeader(null);
    originRef.current = null;
    keyboardTarget.current = null;
    lastOverId.current = null;
    landing.current = null;
    lastAnnouncement.current = undefined;
  }

  // Where a drop lands: at the end of a section whose header it is over, else where the card stands in the preview.
  function readDropPlace({ active, over }: DragEndEvent, drag: DragOrigin): Landing {
    const id = String(active.id);
    const current = orderRef.current;
    const droppable = over ? readDroppable(over.id, prefixes) : undefined;
    if (droppable?.isHeader) {
      const items = readItems(current, droppable.list);
      const isInside = items.includes(id);
      return { list: droppable.list, index: isInside ? items.length - 1 : items.length, total: isInside ? items.length : items.length + 1 };
    }
    const list = findList(current, id) ?? drag.fromList;
    const items = readItems(current, list);
    const overIndex = items.indexOf(String(over?.id));
    return { list, index: overIndex >= 0 ? overIndex : items.indexOf(id), total: items.length };
  }

  // The move a drop makes, or null when the card is back where it started (or over nothing).
  function getMove(event: DragEndEvent, drag: DragOrigin): { move: BoardMove | null; place: Landing } {
    const place = readDropPlace(event, drag);
    const toList = listsByKey.get(place.list);
    const fromList = listsByKey.get(drag.fromList);
    if (!event.over || !toList || !fromList || drag.fromIndex < 0 || !isAccepting(toList.column, drag)) {
      return { move: null, place: readOriginPlace() };
    }
    if (toList.key === fromList.key && place.index === drag.fromIndex) return { move: null, place };
    const move: BoardMove = {
      id: drag.id,
      fromColumn: fromList.column,
      toColumn: toList.column,
      fromIndex: drag.fromIndex,
      toIndex: place.index,
      ...(fromList.section ? { fromSection: fromList.section.id } : {}),
      ...(toList.section ? { toSection: toList.section.id } : {}),
    };
    return { move, place };
  }

  function announceCancel(id: string): string {
    return fillAnnouncement(copy.cancelled, { item: getItemLabel(id), column: readColumnLabel(readColumnOfList(readOriginPlace().list)) });
  }

  // Where a section drops: the place of the section it is over in its column, else where it stands in the preview.
  function readSectionDrop({ over }: DragEndEvent, drag: SectionDrag): SectionLanding {
    const current = sectionOrderRef.current;
    const column = findSectionColumn(current, drag.key) ?? drag.fromColumn;
    const keys = current[column] ?? [];
    const overIndex = keys.indexOf(readSectionKey(over?.id ?? "") ?? "");
    return { column, index: overIndex >= 0 ? overIndex : keys.indexOf(drag.key), total: keys.length };
  }

  function announceSectionCancel(drag: SectionDrag): string {
    return fillAnnouncement(copy.sectionCancelled, { section: readSectionLabel(drag.key), column: readColumnLabel(drag.fromColumn) });
  }

  function handleSectionDragEnd(event: DragEndEvent, drag: SectionDrag) {
    const slot = sectionSlotRef.current;
    const place = slot
      ? { ...slot, total: readItems(orderRef.current, readBoardListKey(slot.column, undefined)).length + 1 }
      : readSectionDrop(event, drag);
    const isMoved =
      event.over !== null && isAcceptingSection(place.column, drag) && (slot !== null || place.column !== drag.fromColumn || place.index !== drag.fromIndex);
    const move: BoardSectionMove | null = isMoved
      ? { id: drag.id, fromColumn: drag.fromColumn, toColumn: place.column, fromIndex: drag.fromIndex, toIndex: place.index }
      : null;
    dropAnnouncement.current = event.over ? formatSectionLanding(copy.sectionDropped, drag.key, move ? place : readSectionOrigin()) : announceSectionCancel(drag);
    resetDrag();
    if (!move) return;
    if (slot) {
      onMoveSection?.(move);
      return;
    }
    // The section keeps its fold in its new column.
    const toKey = readBoardListKey(move.toColumn, move.id);
    setOpenState((current) => (drag.key in current ? { ...current, [toKey]: current[drag.key] ?? false } : current));
    onMoveSection?.(move);
  }

  function handleDragEnd(event: DragEndEvent) {
    const lifted = sectionDragRef.current;
    if (lifted) {
      handleSectionDragEnd(event, lifted);
      return;
    }
    const id = String(event.active.id);
    const drag = originRef.current ?? { id, fromList: "", fromIndex: -1, isKeyboard: false };
    const { move, place } = getMove(event, drag);
    dropAnnouncement.current = event.over ? formatLanding("dropped", id, place) : announceCancel(id);
    resetDrag();
    if (move) onMove(move);
    onDragEnd?.(id, move);
  }

  function handleDragCancel({ active }: { active: { id: UniqueIdentifier } }) {
    const lifted = sectionDragRef.current;
    if (lifted) {
      dropAnnouncement.current = announceSectionCancel(lifted);
      resetDrag();
      return;
    }
    const id = String(active.id);
    dropAnnouncement.current = announceCancel(id);
    resetDrag();
    onDragCancel?.(id);
  }

  const activeList = origin ? findList(order, origin.id) : undefined;

  return (
    <DndContext
      id={contextId}
      sensors={sensors}
      collisionDetection={collisionDetection}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      accessibility={{ announcements: liveAnnouncements, screenReaderInstructions: { draggable: instructions } }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        ref={(node: HTMLDivElement | null) => assignRef(ref, node)}
        role="group"
        aria-label={label}
        data-slot="board"
        data-layout={layout}
        data-disabled={disabled ? "" : undefined}
        data-sorting={origin || sectionDrag ? "" : undefined}
        className={cn("flex min-w-0 max-w-full gap-3 overscroll-x-contain pb-1", LAYOUT_CLASSES[layout].board, className)}
        {...props}
      >
        {columns
          .filter((column) => column.hidden !== true)
          .map((column) => {
            const isColumnAccepting = sectionDrag ? isAcceptingSection(column.id, sectionDrag) : isAccepting(column.id, origin);
            const columnLists = (column.sections ? (sectionOrder[column.id] ?? []).map((key) => listsByKey.get(key)) : lists.filter((list) => list.column === column.id))
              .filter((list) => list !== undefined)
              .map((list) => ({ ...list, items: readItems(order, list.key), isOpen: isOpen(list) }));
            return (
              <BoardColumnView
                key={column.id}
                column={column}
                lists={columnLists}
                prefixes={prefixes}
                sectionMoves={
                  isMovingSections(column)
                    ? { handleLabel: sectionHandleLabel, instructionsId: sectionInstructionsId }
                    : undefined
                }
                isSectionDragging={sectionDrag !== null}
                takesSections={isTakingSections(column)}
                sectionSlot={sectionSlot?.column === column.id ? sectionSlot.index : undefined}
                sectionVariant={sectionVariant}
                overHeader={overHeader}
                onToggle={toggleList}
                nodeRef={(node) => {
                  if (node) columnNodes.current.set(column.id, node);
                  else columnNodes.current.delete(column.id);
                }}
                isAccepting={isColumnAccepting}
                isDragging={origin !== null || sectionDrag !== null}
                list={{ dragBy, isDisabled: disabled || column.disabled === true }}
                emptyText={emptyText}
                renderCard={renderCard}
                renderColumnHeader={renderColumnHeader}
                renderColumnFooter={renderColumnFooter}
                className={cn(LAYOUT_CLASSES[layout].column, columnClassName)}
                cardClassName={cardClassName}
              />
            );
          })}
      </div>
      <DragOverlay dropAnimation={null}>
        {origin && activeList !== undefined ? (
          <SortableListContext.Provider value={{ dragBy, isDisabled: false }}>
            <SortableItemContext.Provider value={OVERLAY_BINDING}>
              <div aria-hidden="true" data-slot="board-card-overlay" className={cn(CARD_CLASSES, OVERLAY_CARD_CLASSES, cardClassName)}>
                {renderCard(origin.id, readColumnOfList(activeList))}
              </div>
            </SortableItemContext.Provider>
          </SortableListContext.Provider>
        ) : null}
        {sectionDrag ? (
          <BoardSectionOverlay
            entry={listsByKey.get(sectionDrag.key)}
            column={sectionDrag.fromColumn}
            isOpen={isOpen(listsByKey.get(sectionDrag.key) ?? { key: "", column: "", section: undefined, items: [] })}
            items={readItems(order, sectionDrag.key)}
            variant={listsByKey.get(sectionDrag.key)?.section?.variant ?? sectionVariant}
            dragBy={dragBy}
            renderCard={renderCard}
            cardClassName={cardClassName}
          />
        ) : null}
      </DragOverlay>
      {columns.some(isMovingSections) ? (
        <div id={sectionInstructionsId} hidden>
          {sectionInstructions}
        </div>
      ) : null}
    </DndContext>
  );
}

interface BoardSectionOverlayProps {
  readonly entry: BoardList | undefined;
  readonly column: string;
  readonly isOpen: boolean;
  readonly items: readonly string[];
  readonly variant: BoardSectionVariant;
  readonly dragBy: SortableDragBy;
  readonly renderCard: (id: string, columnId: string) => ReactNode;
  readonly cardClassName: string | undefined;
}

// The copy of a lifted section that follows the pointer: its header and, when open, its cards, none of them live.
function BoardSectionOverlay({ entry, column, isOpen, items, variant, dragBy, renderCard, cardClassName }: BoardSectionOverlayProps) {
  if (!entry?.section) return null;
  return (
    <SortableListContext.Provider value={{ dragBy, isDisabled: false }}>
      <SortableItemContext.Provider value={OVERLAY_BINDING}>
        <div aria-hidden="true" data-slot="board-section-overlay" className={cn(SECTION_VARIANT_CLASSES[variant], SECTION_OVERLAY_CLASSES)}>
          <div className="flex min-h-8 items-center gap-1 px-0.5 text-ui">
            <span className="inline-flex size-6 shrink-0 items-center justify-center text-muted-foreground">
              <ChevronRight aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className={cn("size-4", isOpen && "rotate-90")} />
            </span>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">{entry.section.header}</div>
          </div>
          {isOpen ? (
            <div className={cn("flex flex-col gap-1.5", variant === "card" && "px-1 pb-1")}>
              {items.map((card) => (
                <div key={card} className={cn(CARD_CLASSES, cardClassName)}>
                  {renderCard(card, column)}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </SortableItemContext.Provider>
    </SortableListContext.Provider>
  );
}

interface ColumnList extends BoardList {
  readonly isOpen: boolean;
}

interface ListBehaviour {
  readonly dragBy: SortableDragBy;
  readonly isDisabled: boolean;
}

// A movable section's handle: its accessible name template and the instructions it is described by.
interface SectionMoves {
  readonly handleLabel: string;
  readonly instructionsId: string;
}

interface BoardColumnViewProps {
  readonly column: BoardColumnData;
  readonly lists: readonly ColumnList[];
  readonly prefixes: Prefixes;
  readonly sectionMoves: SectionMoves | undefined;
  readonly isSectionDragging: boolean;
  // A column of cards that takes sections, and the place a lifted section's slot stands in it.
  readonly takesSections: boolean;
  readonly sectionSlot: number | undefined;
  readonly sectionVariant: BoardSectionVariant;
  readonly overHeader: string | null;
  readonly onToggle: (list: BoardList) => void;
  readonly nodeRef: (node: HTMLDivElement | null) => void;
  readonly isAccepting: boolean;
  readonly isDragging: boolean;
  readonly list: ListBehaviour;
  readonly emptyText: string;
  readonly renderCard: (id: string, columnId: string) => ReactNode;
  readonly renderColumnHeader: ((columnId: string) => ReactNode) | undefined;
  readonly renderColumnFooter: ((columnId: string) => ReactNode) | undefined;
  readonly className: string;
  readonly cardClassName: string | undefined;
}

// A column refusing the lifted card fades and takes no drop; `data-refusing` marks it. Its count is its cards, in all
// its sections.
function BoardColumnView({
  column,
  lists,
  prefixes,
  sectionMoves,
  isSectionDragging,
  takesSections,
  sectionSlot,
  sectionVariant,
  overHeader,
  onToggle,
  nodeRef,
  isAccepting,
  isDragging,
  list,
  emptyText,
  renderCard,
  renderColumnHeader,
  renderColumnFooter,
  className,
  cardClassName,
}: BoardColumnViewProps) {
  const headingId = useId();
  const count = lists.reduce((sum, entry) => sum + entry.items.length, 0);
  const headerSlot = renderColumnHeader?.(column.id);
  // The whole column is the target of a lifted section, so a section lands in a column whose sections are all elsewhere.
  const sectionsArea = useDroppable({
    id: `${prefixes.sections}${column.id}`,
    data: { kind: "sections" },
    disabled: (column.sections === undefined && !takesSections) || !isAccepting || !isSectionDragging,
  });
  const setColumnRef = useCallback(
    (node: HTMLDivElement | null) => {
      nodeRef(node);
      sectionsArea.setNodeRef(node);
    },
    [nodeRef, sectionsArea.setNodeRef],
  );
  // While a section is lifted, no card takes a drop; the column's own acceptance is then the section's. A column of
  // cards that takes the section keeps its cards as targets, so the section's place follows them.
  const shared = { column: column.id, isAccepting: isAccepting && (!isSectionDragging || takesSections), list, emptyText, renderCard, cardClassName };
  return (
    <div
      ref={setColumnRef}
      data-slot="board-column"
      data-column={column.id}
      data-disabled={list.isDisabled ? "" : undefined}
      data-refusing={isDragging && !isAccepting ? "" : undefined}
      className={cn("flex min-w-0 flex-col gap-1 rounded-lg bg-muted p-1.5 transition-opacity data-[refusing]:opacity-50 motion-reduce:transition-none", className)}
    >
      <div data-slot="board-column-header" className="flex min-h-8 items-center gap-2 px-1.5 text-ui">
        <span id={headingId} className="min-w-0 truncate font-medium">
          {column.label}
        </span>
        <span data-slot="board-column-count" aria-hidden="true" className="text-small text-muted-foreground tabular-nums">
          {count}
        </span>
      </div>
      {headerSlot === undefined || headerSlot === null ? null : (
        <div data-slot="board-column-header-slot" className="flex flex-wrap items-center gap-1 px-1.5 pb-1">
          {headerSlot}
        </div>
      )}
      {column.sections ? (
        <BoardSectionsArea id={`${prefixes.sections}${column.id}`} sortableIds={lists.map((entry) => `${prefixes.section}${entry.key}`)} headingId={headingId}>
          {lists.map((entry) => (
            <BoardSectionView
              key={entry.key}
              entry={entry}
              listDroppableId={`${prefixes.list}${entry.key}`}
              headerDroppableId={`${prefixes.header}${entry.key}`}
              sortableId={`${prefixes.section}${entry.key}`}
              moves={sectionMoves}
              isSectionAccepting={isAccepting}
              variant={entry.section?.variant ?? sectionVariant}
              isOver={overHeader === entry.key}
              onToggle={onToggle}
              {...shared}
            />
          ))}
        </BoardSectionsArea>
      ) : (
        lists.map((entry) => (
          <BoardListView
            key={entry.key}
            items={entry.items}
            droppableId={`${prefixes.list}${entry.key}`}
            slot="board-column-list"
            name={{ "aria-labelledby": headingId }}
            slotIndex={sectionSlot}
            {...shared}
          />
        ))
      )}
      {renderColumnFooter?.(column.id)}
    </div>
  );
}

interface BoardListViewProps {
  readonly items: readonly string[];
  readonly droppableId: string;
  readonly slot: "board-column-list" | "board-section-list";
  readonly name: { readonly "aria-labelledby": string } | { readonly "aria-label": string };
  readonly id?: string;
  // Inside a card section the cards sit slightly inset from its border.
  readonly inset?: boolean;
  // Where a lifted section's dashed slot stands among the cards.
  readonly slotIndex?: number | undefined;
  readonly column: string;
  readonly isAccepting: boolean;
  readonly list: ListBehaviour;
  readonly emptyText: string;
  readonly renderCard: (id: string, columnId: string) => ReactNode;
  readonly cardClassName: string | undefined;
}

// The cards of one list (a column or an open section): a droppable sortable list.
function BoardListView({ items, droppableId, slot, name, id, inset = false, slotIndex, column, isAccepting, list, emptyText, renderCard, cardClassName }: BoardListViewProps) {
  const { setNodeRef } = useDroppable({ id: droppableId, data: { column }, disabled: !isAccepting });
  const sectionSlot = <li aria-hidden="true" data-slot="board-section-slot" className="min-h-12 rounded-lg border border-dashed border-border" />;
  return (
    <SortableContext id={droppableId} items={[...items]} strategy={verticalListSortingStrategy}>
      <SortableListContext.Provider value={list}>
        <ul ref={setNodeRef} id={id} {...name} data-slot={slot} className={cn(slot === "board-column-list" ? "flex min-h-12 flex-col gap-1.5" : "flex min-h-8 flex-col gap-1.5", inset && "px-1 pb-1")}>
          {items.map((card, index) => (
            <Fragment key={card}>
              {index === slotIndex ? sectionSlot : null}
              <BoardCard id={card} column={column} isAccepting={isAccepting} className={cardClassName}>
                {renderCard(card, column)}
              </BoardCard>
            </Fragment>
          ))}
          {slotIndex !== undefined && slotIndex >= items.length ? sectionSlot : null}
          {items.length === 0 && slotIndex === undefined ? (
            <li data-slot="board-column-empty" className="px-1.5 py-2 text-small text-muted-foreground">
              {emptyText}
            </li>
          ) : null}
        </ul>
      </SortableListContext.Provider>
    </SortableContext>
  );
}

interface BoardSectionsAreaProps {
  readonly id: string;
  readonly sortableIds: readonly string[];
  readonly headingId: string;
  readonly children: ReactNode;
}

// A column's sections: a sortable list of sections.
function BoardSectionsArea({ id, sortableIds, headingId, children }: BoardSectionsAreaProps) {
  return (
    <SortableContext id={id} items={[...sortableIds]} strategy={verticalListSortingStrategy}>
      <div data-slot="board-column-sections" role="group" aria-labelledby={headingId} className="flex flex-col gap-1">
        {children}
      </div>
    </SortableContext>
  );
}

interface BoardSectionViewProps extends Omit<BoardListViewProps, "items" | "droppableId" | "slot" | "name" | "id" | "inset" | "slotIndex"> {
  readonly entry: ColumnList;
  readonly listDroppableId: string;
  readonly headerDroppableId: string;
  readonly sortableId: string;
  readonly moves: SectionMoves | undefined;
  readonly isSectionAccepting: boolean;
  readonly variant: BoardSectionVariant;
  readonly isOver: boolean;
  readonly onToggle: (list: BoardList) => void;
}

// One section: a header that folds its cards (a button with a chevron, then the app's header) and, when open, the
// cards. The header is a drop target of its own, open or folded: a card dropped on it lands at the section's end.
function BoardSectionView({
  entry,
  listDroppableId,
  headerDroppableId,
  sortableId,
  moves,
  isSectionAccepting,
  variant,
  isOver,
  onToggle,
  ...shared
}: BoardSectionViewProps) {
  const listId = useId();
  const { setNodeRef } = useDroppable({ id: headerDroppableId, data: { column: shared.column }, disabled: !shared.isAccepting });
  const sortable = useSortable({
    id: sortableId,
    data: { kind: "section", column: shared.column },
    disabled: { draggable: moves === undefined, droppable: !isSectionAccepting },
  });
  const section = entry.section;
  if (!section) return null;
  // A section that moves carries a handle bound to its own sortable, described by the section instructions.
  const binding: SortableItemBinding | undefined = moves
    ? {
        attributes: { ...sortable.attributes, "aria-describedby": moves.instructionsId },
        listeners: sortable.listeners,
        setActivatorNodeRef: sortable.setActivatorNodeRef,
        dragBy: "handle",
        isDisabled: false,
      }
    : undefined;
  // A press on the header's free space folds too; a press on a control inside the app's header stays the control's.
  function handleHeaderClick(event: MouseEvent<HTMLDivElement>) {
    const control = event.target instanceof Element ? event.target.closest(INTERACTIVE_SELECTOR) : null;
    if (control === null || !event.currentTarget.contains(control)) onToggle(entry);
  }
  return (
    <div
      ref={moves ? sortable.setNodeRef : undefined}
      data-slot="board-section"
      data-section={section.id}
      data-open={entry.isOpen ? "" : undefined}
      data-variant={variant === "card" ? "card" : undefined}
      data-dragging={sortable.isDragging ? "" : undefined}
      className={cn(SECTION_VARIANT_CLASSES[variant], moves && SECTION_DRAGGING_CLASSES)}
      style={moves ? { transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition } : undefined}
    >
      {/* The fold button is the keyboard's way in; the click on the free space is only a larger pointer target. */}
      <div
        ref={setNodeRef}
        data-slot="board-section-header"
        data-over={isOver ? "" : undefined}
        onClick={handleHeaderClick}
        className="flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-0.5 text-ui transition-colors hover:bg-accent data-[over]:bg-accent-strong motion-reduce:transition-none"
      >
        <button
          type="button"
          data-slot="board-section-toggle"
          aria-label={section.label}
          aria-expanded={entry.isOpen}
          aria-controls={entry.isOpen ? listId : undefined}
          onClick={() => onToggle(entry)}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:size-touch-target"
        >
          <ChevronRight
            aria-hidden="true"
            strokeWidth={ICON_STROKE_WIDTH}
            className={cn("size-4 transition-transform duration-150 motion-reduce:transition-none", entry.isOpen && "rotate-90")}
          />
        </button>
        <div data-slot="board-section-title" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
          {section.header}
        </div>
        {binding && moves ? (
          <SortableItemContext.Provider value={binding}>
            <SortableHandle data-slot="board-section-handle" label={fillAnnouncement(moves.handleLabel, { section: section.label })} />
          </SortableItemContext.Provider>
        ) : null}
      </div>
      {entry.isOpen ? (
        <BoardListView
          items={entry.items}
          droppableId={listDroppableId}
          slot="board-section-list"
          name={{ "aria-label": section.label }}
          id={listId}
          inset={variant === "card"}
          {...shared}
        />
      ) : null}
    </div>
  );
}

interface BoardCardProps {
  readonly id: string;
  readonly column: string;
  readonly isAccepting: boolean;
  readonly className: string | undefined;
  readonly children: ReactNode;
}

// One card: in `row` mode the card itself is the drag target and is focusable; in `handle` mode a `SortableHandle`
// inside it is; in `activator` mode a `SortableActivator` takes the press and the card the keyboard.
function BoardCard({ id, column, isAccepting, className, children }: BoardCardProps) {
  const list = useContext(SortableListContext);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    data: { column },
    attributes: { role: "listitem" },
    disabled: { draggable: list.isDisabled, droppable: !isAccepting },
  });
  const binding: SortableItemBinding = { attributes, listeners, setActivatorNodeRef, dragBy: list.dragBy, isDisabled: list.isDisabled };
  const isRowActivator = list.dragBy !== "handle";
  const setCardRef = useCallback(
    (node: HTMLLIElement | null) => {
      setNodeRef(node);
      if (isRowActivator) setActivatorNodeRef(node);
    },
    [setNodeRef, setActivatorNodeRef, isRowActivator],
  );
  return (
    <SortableItemContext.Provider value={binding}>
      <li
        ref={setCardRef}
        data-slot="board-card"
        data-id={id}
        data-column={column}
        data-disabled={list.isDisabled ? "" : undefined}
        data-dragging={isDragging ? "" : undefined}
        className={cn(CARD_CLASSES, className)}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        {...getRowBinding(binding)}
      >
        {children}
      </li>
    </SortableItemContext.Provider>
  );
}
