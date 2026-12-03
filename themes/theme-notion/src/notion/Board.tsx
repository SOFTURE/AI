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
import type { BoardMove } from "./board-move.js";
import { ICON_STROKE_WIDTH } from "./icon-stroke.js";
import type { SortableDragBy } from "./Sortable.js";
import { SortableItemContext, SortableListContext, type SortableItemBinding } from "../lib/sortable-context.js";
import { assignRef, fillAnnouncement, getRowBinding } from "../lib/sortable-helpers.js";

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

// A section is open by the reader's last toggle, or by its `isOpenInitially`; a column of cards is always open.
function readOpen(state: Readonly<Record<string, boolean>>, list: BoardList): boolean {
  return list.section === undefined || (state[list.key] ?? list.section.isOpenInitially ?? false);
}

function findList(order: ListOrder, id: string): string | undefined {
  return Object.keys(order).find((list) => order[list]?.includes(id));
}

// A list's droppables carry a per-board prefix, so they never collide with a card's id: the list itself, and the
// header of a section (a drop there lands at the section's end).
function readDroppable(id: UniqueIdentifier, prefixes: { readonly list: string; readonly header: string }): DroppableRef | undefined {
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
  const prefixes = { list: `${contextId}:list:`, header: `${contextId}:header:` };
  const [preview, setPreview] = useState<ListOrder | null>(null);
  const [origin, setOrigin] = useState<DragOrigin | null>(null);
  const [openState, setOpenState] = useState<Readonly<Record<string, boolean>>>({});
  const [overHeader, setOverHeader] = useState<string | null>(null);
  const lists = toLists(columns);
  const listsByKey = new Map(lists.map((list) => [list.key, list]));
  const order = preview ?? toOrder(lists);
  const orderRef = useRef(order);
  orderRef.current = order;
  const originRef = useRef(origin);
  originRef.current = origin;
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
    const target = findKeyboardTarget(event.code, String(active.id), over?.id);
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

  // Whether the pointer is inside a shown column that refuses the lifted card; read by the stable collision detection.
  const isOverRefusingColumn = useRef<(point: Point) => boolean>(() => false);
  isOverRefusingColumn.current = (point) =>
    [...columnNodes.current].some(([column, node]) => !isAccepting(column, originRef.current) && isInside(node.getBoundingClientRect(), point));

  const listPrefix = prefixes.list;
  const headerPrefix = prefixes.header;
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      if (args.pointerCoordinates === null && keyboardTarget.current !== null) return [{ id: keyboardTarget.current }];
      // A column that refuses the card is no target, and a drop over it is cancelled, whatever the pointer passed.
      if (args.pointerCoordinates !== null && isOverRefusingColumn.current(args.pointerCoordinates)) return [];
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
    [listPrefix, headerPrefix],
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      movedToNewList.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [preview]);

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

  const liveAnnouncements: Announcements = {
    onDragStart: ({ active }) => {
      const place = readOriginPlace();
      lastAnnouncement.current = formatLanding("moved", String(active.id), place);
      return formatLanding("pickedUp", String(active.id), place);
    },
    onDragOver: ({ active }) => announceOnce(formatLanding("moved", String(active.id), landing.current ?? readOriginPlace())),
    onDragEnd: () => dropAnnouncement.current,
    onDragCancel: () => dropAnnouncement.current,
  };

  function lightHeader(list: string | null) {
    if (overHeaderRef.current === list) return;
    overHeaderRef.current = list;
    setOverHeader(list);
  }

  function handleDragStart({ active, activatorEvent }: DragStartEvent) {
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

  function handleDragOver({ active, over }: DragOverEvent) {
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

  function handleDragEnd(event: DragEndEvent) {
    const id = String(event.active.id);
    const drag = originRef.current ?? { id, fromList: "", fromIndex: -1, isKeyboard: false };
    const { move, place } = getMove(event, drag);
    dropAnnouncement.current = event.over ? formatLanding("dropped", id, place) : announceCancel(id);
    resetDrag();
    if (move) onMove(move);
    onDragEnd?.(id, move);
  }

  function handleDragCancel({ active }: { active: { id: UniqueIdentifier } }) {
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
        data-sorting={origin ? "" : undefined}
        className={cn("flex min-w-0 max-w-full gap-3 overscroll-x-contain pb-1", LAYOUT_CLASSES[layout].board, className)}
        {...props}
      >
        {columns
          .filter((column) => column.hidden !== true)
          .map((column) => {
            const isColumnAccepting = isAccepting(column.id, origin);
            const columnLists = lists
              .filter((list) => list.column === column.id)
              .map((list) => ({ ...list, items: readItems(order, list.key), isOpen: isOpen(list) }));
            return (
              <BoardColumnView
                key={column.id}
                column={column}
                lists={columnLists}
                prefixes={prefixes}
                overHeader={overHeader}
                onToggle={toggleList}
                nodeRef={(node) => {
                  if (node) columnNodes.current.set(column.id, node);
                  else columnNodes.current.delete(column.id);
                }}
                isAccepting={isColumnAccepting}
                isDragging={origin !== null}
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
      </DragOverlay>
    </DndContext>
  );
}

interface ColumnList extends BoardList {
  readonly isOpen: boolean;
}

interface ListBehaviour {
  readonly dragBy: SortableDragBy;
  readonly isDisabled: boolean;
}

interface BoardColumnViewProps {
  readonly column: BoardColumnData;
  readonly lists: readonly ColumnList[];
  readonly prefixes: { readonly list: string; readonly header: string };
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
  const shared = { column: column.id, isAccepting, list, emptyText, renderCard, cardClassName };
  return (
    <div
      ref={nodeRef}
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
        <div data-slot="board-column-sections" role="group" aria-labelledby={headingId} className="flex flex-col gap-1">
          {lists.map((entry) => (
            <BoardSectionView
              key={entry.key}
              entry={entry}
              listDroppableId={`${prefixes.list}${entry.key}`}
              headerDroppableId={`${prefixes.header}${entry.key}`}
              isOver={overHeader === entry.key}
              onToggle={onToggle}
              {...shared}
            />
          ))}
        </div>
      ) : (
        lists.map((entry) => (
          <BoardListView
            key={entry.key}
            items={entry.items}
            droppableId={`${prefixes.list}${entry.key}`}
            slot="board-column-list"
            name={{ "aria-labelledby": headingId }}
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
  readonly column: string;
  readonly isAccepting: boolean;
  readonly list: ListBehaviour;
  readonly emptyText: string;
  readonly renderCard: (id: string, columnId: string) => ReactNode;
  readonly cardClassName: string | undefined;
}

// The cards of one list (a column or an open section): a droppable sortable list.
function BoardListView({ items, droppableId, slot, name, id, column, isAccepting, list, emptyText, renderCard, cardClassName }: BoardListViewProps) {
  const { setNodeRef } = useDroppable({ id: droppableId, data: { column }, disabled: !isAccepting });
  return (
    <SortableContext id={droppableId} items={[...items]} strategy={verticalListSortingStrategy}>
      <SortableListContext.Provider value={list}>
        <ul ref={setNodeRef} id={id} {...name} data-slot={slot} className={slot === "board-column-list" ? "flex min-h-12 flex-col gap-1.5" : "flex min-h-8 flex-col gap-1.5"}>
          {items.map((card) => (
            <BoardCard key={card} id={card} column={column} isAccepting={isAccepting} className={cardClassName}>
              {renderCard(card, column)}
            </BoardCard>
          ))}
          {items.length === 0 ? (
            <li data-slot="board-column-empty" className="px-1.5 py-2 text-small text-muted-foreground">
              {emptyText}
            </li>
          ) : null}
        </ul>
      </SortableListContext.Provider>
    </SortableContext>
  );
}

interface BoardSectionViewProps extends Omit<BoardListViewProps, "items" | "droppableId" | "slot" | "name" | "id"> {
  readonly entry: ColumnList;
  readonly listDroppableId: string;
  readonly headerDroppableId: string;
  readonly isOver: boolean;
  readonly onToggle: (list: BoardList) => void;
}

// One section: a header that folds its cards (a button with a chevron, then the app's header) and, when open, the
// cards. The header is a drop target of its own, open or folded: a card dropped on it lands at the section's end.
function BoardSectionView({ entry, listDroppableId, headerDroppableId, isOver, onToggle, ...shared }: BoardSectionViewProps) {
  const listId = useId();
  const { setNodeRef } = useDroppable({ id: headerDroppableId, data: { column: shared.column }, disabled: !shared.isAccepting });
  const section = entry.section;
  if (!section) return null;
  // A press on the header's free space folds too; a press on a control inside the app's header stays the control's.
  function handleHeaderClick(event: MouseEvent<HTMLDivElement>) {
    const control = event.target instanceof Element ? event.target.closest(INTERACTIVE_SELECTOR) : null;
    if (control === null || !event.currentTarget.contains(control)) onToggle(entry);
  }
  return (
    <div data-slot="board-section" data-section={section.id} data-open={entry.isOpen ? "" : undefined} className="flex flex-col gap-1">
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
      </div>
      {entry.isOpen ? (
        <BoardListView
          items={entry.items}
          droppableId={listDroppableId}
          slot="board-section-list"
          name={{ "aria-label": section.label }}
          id={listId}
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
