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
import { useCallback, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode, type Ref } from "react";

import { en as messages } from "../messages/en.js";
import { cn } from "../lib/utils.js";
import type { BoardMove } from "./board-move.js";
import type { SortableDragBy } from "./Sortable.js";
import { SortableItemContext, SortableListContext, type SortableItemBinding } from "../lib/sortable-context.js";
import { assignRef, fillAnnouncement, getRowBinding } from "../lib/sortable-helpers.js";

// One column of a `Board`: its id, heading and the ids of its cards in order.
export interface BoardColumnData {
  readonly id: string;
  readonly label: string;
  readonly items: readonly string[];
  // Whether a card from another column may land here; without it the column takes every card.
  readonly accepts?: (id: string, fromColumn: string) => boolean;
  // A read-only column: its cards do not lift and no card from another column lands here.
  readonly disabled?: boolean;
}

// What a screen reader hears while a card moves. `{item}` is the card's label, `{column}` the column's heading,
// `{position}` and `{total}` its place in that column.
export interface BoardAnnouncements {
  readonly pickedUp: string;
  readonly moved: string;
  readonly dropped: string;
  readonly cancelled: string;
}

// `scroll`: the columns sit in a row inside the board's own horizontal scroller; `stack`: below `md` they stack.
export type BoardLayout = "scroll" | "stack";

export interface BoardProps extends Omit<ComponentProps<"div">, "children" | "ref" | "onDragStart" | "onDragEnd" | "onDragCancel"> {
  readonly ref?: Ref<HTMLDivElement>;
  // The board's accessible name.
  readonly label: string;
  // The columns in order, each with its cards' ids; the app owns the order.
  readonly columns: readonly BoardColumnData[];
  // Called on a drop that moves a card to another place or column.
  readonly onMove: (move: BoardMove) => void;
  // A card's content; the board wraps it in the card element. It also renders the card that follows the pointer.
  readonly renderCard: (id: string, columnId: string) => ReactNode;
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

type ColumnOrder = Readonly<Record<string, readonly string[]>>;

interface DragOrigin {
  readonly id: string;
  readonly fromColumn: string;
  readonly fromIndex: number;
  readonly isKeyboard: boolean;
}

interface Landing {
  readonly column: string;
  readonly index: number;
  readonly total: number;
}

const HANDLE_MOUSE_DISTANCE = 4;
// The arrow keys' codes as plain strings, so they compare with `event.code`.
const KEY_DOWN: string = KeyboardCode.Down;
const KEY_UP: string = KeyboardCode.Up;
const KEY_RIGHT: string = KeyboardCode.Right;
const ARROW_KEYS: readonly string[] = [KEY_DOWN, KEY_UP, KeyboardCode.Left, KEY_RIGHT];

const LAYOUT_CLASSES: Readonly<Record<BoardLayout, { board: string; column: string }>> = {
  scroll: { board: "flex-row items-start overflow-x-auto", column: "w-72 shrink-0" },
  stack: { board: "flex-col md:flex-row md:items-start md:overflow-x-auto", column: "w-full md:w-72 md:shrink-0" },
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

function toOrder(columns: readonly BoardColumnData[]): ColumnOrder {
  return Object.fromEntries(columns.map((column) => [column.id, column.items]));
}

function findColumn(order: ColumnOrder, id: string): string | undefined {
  return Object.keys(order).find((column) => order[column]?.includes(id));
}

// A column droppable's id carries a per-board prefix, so it never collides with a card's id.
function readColumnOfDroppable(id: UniqueIdentifier, prefix: string): string | undefined {
  const value = String(id);
  return value.startsWith(prefix) ? value.slice(prefix.length) : undefined;
}

// A board of columns whose cards are dragged inside a column and from one column to another: a long press lifts a card
// on a touch screen, a mouse drags it, the keyboard picks it up with Space or Enter, moves it with the up and down
// arrows inside its column and with the left and right arrows to the next column that takes it. While a card is
// lifted the board shows where it would land; the order stays with the app, which gets `onMove` on the drop.
export function Board({
  label,
  columns,
  onMove,
  renderCard,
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
  const columnPrefix = `${contextId}:column:`;
  const [preview, setPreview] = useState<ColumnOrder | null>(null);
  const [origin, setOrigin] = useState<DragOrigin | null>(null);
  const order = preview ?? toOrder(columns);
  const orderRef = useRef(order);
  orderRef.current = order;
  const originRef = useRef(origin);
  originRef.current = origin;
  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const keyboardTarget = useRef<UniqueIdentifier | null>(null);
  const movedToNewColumn = useRef(false);
  const landing = useRef<Landing | null>(null);
  const lastAnnouncement = useRef<string | undefined>(undefined);
  const dropAnnouncement = useRef<string | undefined>(undefined);
  const hold = { delay: holdDelay, tolerance };
  const copy = { ...messages.board, ...announcements };
  const columnsById = new Map(columns.map((column) => [column.id, column]));

  // A column takes the lifted card when it is the card's own column, or it is not read-only and its `accepts` agrees.
  function isAccepting(columnId: string, drag: DragOrigin | null): boolean {
    if (!drag || columnId === drag.fromColumn) return true;
    const column = columnsById.get(columnId);
    if (!column || column.disabled) return false;
    return column.accepts ? column.accepts(drag.id, drag.fromColumn) : true;
  }

  // The column a droppable (a column or a card) belongs to in the current order.
  function readColumnOf(id: UniqueIdentifier): string | undefined {
    return readColumnOfDroppable(id, columnPrefix) ?? findColumn(orderRef.current, String(id));
  }

  // The keyboard moves over the board's own order, not the layout: up and down inside the column, left and right to
  // the next column that takes the card, at the same place or its end. The collision detection follows the target.
  const coordinateGetter: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
    if (!ARROW_KEYS.includes(event.code)) return undefined;
    event.preventDefault();
    const { active, over, droppableRects } = context;
    if (!active) return undefined;
    const target = findKeyboardTarget(event.code, String(active.id), over?.id);
    if (target === null) return undefined;
    keyboardTarget.current = target;
    const rect = droppableRects.get(target);
    // Without a measured rect, a one-pixel step still makes the board run its collision detection again.
    return rect ? { x: rect.left, y: rect.top } : { x: currentCoordinates.x, y: currentCoordinates.y + 1 };
  };

  function findKeyboardTarget(code: string, id: string, overId: UniqueIdentifier | undefined): UniqueIdentifier | null {
    const current = orderRef.current;
    const column = findColumn(current, id);
    if (column === undefined) return null;
    const items = current[column] ?? [];
    const overIndex = overId === undefined ? -1 : items.indexOf(String(overId));
    const position = overIndex >= 0 ? overIndex : items.indexOf(id);
    if (code === KEY_DOWN || code === KEY_UP) {
      const next = items[position + (code === KEY_DOWN ? 1 : -1)];
      return next ?? null;
    }
    const ids = columns.map((entry) => entry.id);
    const step = code === KEY_RIGHT ? 1 : -1;
    for (let index = ids.indexOf(column) + step; index >= 0 && index < ids.length; index += step) {
      const candidate = ids[index];
      if (candidate === undefined || !isAccepting(candidate, originRef.current)) continue;
      const cards = current[candidate] ?? [];
      return cards[Math.min(position, cards.length)] ?? `${columnPrefix}${candidate}`;
    }
    return null;
  }

  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      if (args.pointerCoordinates === null && keyboardTarget.current !== null) return [{ id: keyboardTarget.current }];
      const pointerHits = pointerWithin(args);
      const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(args);
      let overId = getFirstCollision(hits, "id");
      if (overId !== null) {
        // Over a column with cards: the closest of its cards is the target, so the drop index follows the pointer.
        const column = readColumnOfDroppable(overId, columnPrefix);
        const cards = column === undefined ? [] : (orderRef.current[column] ?? []);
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
      // Right after a card changed column the layout moves under the pointer: keep the last target meanwhile.
      if (movedToNewColumn.current && args.active) lastOverId.current = args.active.id;
      return lastOverId.current === null ? [] : [{ id: lastOverId.current }];
    },
    [columnPrefix],
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      movedToNewColumn.current = false;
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

  function formatLanding(template: string, id: string, place: Landing): string {
    const column = columnsById.get(place.column)?.label ?? place.column;
    return fillAnnouncement(template, { item: getItemLabel(id), column, position: place.index + 1, total: place.total });
  }

  function announceOnce(text: string): string | undefined {
    if (text === lastAnnouncement.current) return undefined;
    lastAnnouncement.current = text;
    return text;
  }

  const liveAnnouncements: Announcements = {
    onDragStart: ({ active }) => {
      const drag = originRef.current;
      const items = drag ? (orderRef.current[drag.fromColumn] ?? []) : [];
      const place = { column: drag?.fromColumn ?? "", index: drag?.fromIndex ?? 0, total: items.length };
      lastAnnouncement.current = formatLanding(copy.moved, String(active.id), place);
      return formatLanding(copy.pickedUp, String(active.id), place);
    },
    onDragOver: ({ active }) => {
      const place = landing.current;
      return place ? announceOnce(formatLanding(copy.moved, String(active.id), place)) : undefined;
    },
    onDragEnd: () => dropAnnouncement.current,
    onDragCancel: () => dropAnnouncement.current,
  };

  function handleDragStart({ active, activatorEvent }: DragStartEvent) {
    const id = String(active.id);
    const fromColumn = findColumn(orderRef.current, id) ?? "";
    const drag: DragOrigin = {
      id,
      fromColumn,
      fromIndex: orderRef.current[fromColumn]?.indexOf(id) ?? -1,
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
    if (!over || !drag) return;
    const id = String(active.id);
    const current = orderRef.current;
    const fromColumn = findColumn(current, id);
    const toColumn = readColumnOf(over.id);
    if (fromColumn === undefined || toColumn === undefined) return;
    const target = current[toColumn] ?? [];
    const isColumn = readColumnOfDroppable(over.id, columnPrefix) !== undefined;
    if (fromColumn === toColumn) {
      const index = isColumn ? target.indexOf(id) : target.indexOf(String(over.id));
      landing.current = { column: toColumn, index, total: target.length };
      return;
    }
    if (!isAccepting(toColumn, drag)) return;
    const translated = active.rect.current.translated;
    const isBelow = !drag.isKeyboard && translated !== null && translated.top > over.rect.top + over.rect.height / 2;
    const index = isColumn ? target.length : target.indexOf(String(over.id)) + (isBelow ? 1 : 0);
    const next: ColumnOrder = {
      ...current,
      [fromColumn]: (current[fromColumn] ?? []).filter((card) => card !== id),
      [toColumn]: [...target.slice(0, index), id, ...target.slice(index)],
    };
    orderRef.current = next;
    movedToNewColumn.current = true;
    // The keyboard then stands on the card itself in its new column.
    if (drag.isKeyboard) keyboardTarget.current = active.id;
    landing.current = { column: toColumn, index, total: target.length + 1 };
    setPreview(next);
  }

  function resetDrag() {
    setPreview(null);
    setOrigin(null);
    originRef.current = null;
    keyboardTarget.current = null;
    lastOverId.current = null;
    landing.current = null;
    lastAnnouncement.current = undefined;
  }

  // The move a drop makes, or null when the card is back where it started (or over nothing).
  function getMove({ active, over }: DragEndEvent, drag: DragOrigin): { move: BoardMove | null; place: Landing } {
    const id = String(active.id);
    const current = orderRef.current;
    const column = findColumn(current, id) ?? drag.fromColumn;
    const items = current[column] ?? [];
    const overIndex = over ? items.indexOf(String(over.id)) : -1;
    const index = overIndex >= 0 ? overIndex : items.indexOf(id);
    const place = { column, index, total: items.length };
    if (!over || !isAccepting(column, drag)) {
      return { move: null, place: { column: drag.fromColumn, index: drag.fromIndex, total: toOrder(columns)[drag.fromColumn]?.length ?? 0 } };
    }
    if (column === drag.fromColumn && index === drag.fromIndex) return { move: null, place };
    return { move: { id, fromColumn: drag.fromColumn, toColumn: column, fromIndex: drag.fromIndex, toIndex: index }, place };
  }

  function handleDragEnd(event: DragEndEvent) {
    const drag = originRef.current;
    const id = String(event.active.id);
    if (!drag) {
      resetDrag();
      onDragEnd?.(id, null);
      return;
    }
    const { move, place } = getMove(event, drag);
    dropAnnouncement.current = event.over
      ? formatLanding(copy.dropped, id, place)
      : fillAnnouncement(copy.cancelled, { item: getItemLabel(id), column: columnsById.get(drag.fromColumn)?.label ?? drag.fromColumn });
    resetDrag();
    if (move) onMove(move);
    onDragEnd?.(id, move);
  }

  function handleDragCancel({ active }: { active: { id: UniqueIdentifier } }) {
    const drag = originRef.current;
    const id = String(active.id);
    const column = drag?.fromColumn ?? "";
    dropAnnouncement.current = fillAnnouncement(copy.cancelled, { item: getItemLabel(id), column: columnsById.get(column)?.label ?? column });
    resetDrag();
    onDragCancel?.(id);
  }

  const activeColumn = origin ? findColumn(order, origin.id) : undefined;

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
        {columns.map((column) => (
          <BoardColumnView
            key={column.id}
            column={column}
            items={order[column.id] ?? []}
            droppableId={`${columnPrefix}${column.id}`}
            isAccepting={isAccepting(column.id, origin)}
            isDragging={origin !== null}
            dragBy={dragBy}
            isDisabled={disabled || column.disabled === true}
            emptyText={emptyText}
            renderCard={renderCard}
            renderColumnFooter={renderColumnFooter}
            className={cn(LAYOUT_CLASSES[layout].column, columnClassName)}
            cardClassName={cardClassName}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {origin && activeColumn !== undefined ? (
          <SortableListContext.Provider value={{ dragBy, isDisabled: false }}>
            <SortableItemContext.Provider value={OVERLAY_BINDING}>
              <div aria-hidden="true" data-slot="board-card-overlay" className={cn(CARD_CLASSES, OVERLAY_CARD_CLASSES, cardClassName)}>
                {renderCard(origin.id, activeColumn)}
              </div>
            </SortableItemContext.Provider>
          </SortableListContext.Provider>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

interface BoardColumnViewProps {
  readonly column: BoardColumnData;
  readonly items: readonly string[];
  readonly droppableId: string;
  readonly isAccepting: boolean;
  readonly isDragging: boolean;
  readonly dragBy: SortableDragBy;
  readonly isDisabled: boolean;
  readonly emptyText: string;
  readonly renderCard: (id: string, columnId: string) => ReactNode;
  readonly renderColumnFooter: ((columnId: string) => ReactNode) | undefined;
  readonly className: string;
  readonly cardClassName: string | undefined;
}

// A column refusing the lifted card fades and takes no drop; `data-refusing` marks it.
function BoardColumnView({
  column,
  items,
  droppableId,
  isAccepting,
  isDragging,
  dragBy,
  isDisabled,
  emptyText,
  renderCard,
  renderColumnFooter,
  className,
  cardClassName,
}: BoardColumnViewProps) {
  const headingId = useId();
  const { setNodeRef } = useDroppable({ id: droppableId, data: { column: column.id }, disabled: !isAccepting });
  return (
    <div
      data-slot="board-column"
      data-column={column.id}
      data-disabled={isDisabled ? "" : undefined}
      data-refusing={isDragging && !isAccepting ? "" : undefined}
      className={cn("flex min-w-0 flex-col gap-1 rounded-lg bg-muted p-1.5 transition-opacity data-[refusing]:opacity-50 motion-reduce:transition-none", className)}
    >
      <div data-slot="board-column-header" className="flex min-h-8 items-center gap-2 px-1.5 text-ui">
        <span id={headingId} className="min-w-0 truncate font-medium">
          {column.label}
        </span>
        <span data-slot="board-column-count" aria-hidden="true" className="text-small text-muted-foreground tabular-nums">
          {items.length}
        </span>
      </div>
      <SortableContext id={droppableId} items={[...items]} strategy={verticalListSortingStrategy}>
        <SortableListContext.Provider value={{ dragBy, isDisabled }}>
          <ul ref={setNodeRef} aria-labelledby={headingId} data-slot="board-column-list" className="flex min-h-12 flex-col gap-1.5">
            {items.map((id) => (
              <BoardCard key={id} id={id} column={column.id} isAccepting={isAccepting} className={cardClassName}>
                {renderCard(id, column.id)}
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
      {renderColumnFooter?.(column.id)}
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
