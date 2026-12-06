import { readBoardListItems, readBoardListKey } from "../lib/board-lists.js";

// A card's move on a `Board`: from one column and place to another (or the same) column and place. `toIndex` is the
// card's index in `toColumn` once it has moved. In a column of sections, `fromSection` / `toSection` name the section
// and the indexes count inside it.
export interface BoardMove {
  readonly id: string;
  readonly fromColumn: string;
  readonly toColumn: string;
  readonly fromIndex: number;
  readonly toIndex: number;
  readonly fromSection?: string;
  readonly toSection?: string;
}

// The board's order: each column's id with its cards' ids in order.
export type BoardOrder = Readonly<Record<string, readonly string[]>>;

// The order after a move, as a new object; the input is not changed. A move whose card is not where it says, or whose
// target column is unknown, returns the order unchanged.
export function applyBoardMove(order: BoardOrder, move: BoardMove): Record<string, string[]> {
  const next = Object.fromEntries(Object.entries(order).map(([column, ids]) => [column, [...ids]]));
  const from = next[move.fromColumn];
  const to = next[move.toColumn];
  if (!from || !to || from[move.fromIndex] !== move.id) return next;
  from.splice(move.fromIndex, 1);
  to.splice(Math.min(Math.max(move.toIndex, 0), to.length), 0, move.id);
  return next;
}

// The shape `applyBoardColumnsMove` reads: a column with its cards, or with sections that hold them.
export interface BoardMovableColumn {
  readonly id: string;
  readonly items?: readonly string[];
  readonly sections?: readonly { readonly id: string; readonly items: readonly string[] }[];
}

function toListOrder(columns: readonly BoardMovableColumn[]): Record<string, string[]> {
  const entries = columns.flatMap((column): [string, string[]][] =>
    column.sections
      ? column.sections.map((section) => [readBoardListKey(column.id, section.id), [...section.items]])
      : [[readBoardListKey(column.id, undefined), [...(column.items ?? [])]]],
  );
  return Object.fromEntries(entries);
}

// The columns after a move, as new objects (sections included); the input is not changed. A move whose card is not
// where it says, or whose target column or section is unknown, returns the columns unchanged.
export function applyBoardColumnsMove<T extends BoardMovableColumn>(columns: readonly T[], move: BoardMove): T[] {
  const lists = toListOrder(columns);
  const fromKey = readBoardListKey(move.fromColumn, move.fromSection);
  const toKey = readBoardListKey(move.toColumn, move.toSection);
  const from = lists[fromKey];
  if (!from || !lists[toKey] || from[move.fromIndex] !== move.id) return [...columns];
  const next = applyBoardMove(lists, { ...move, fromColumn: fromKey, toColumn: toKey });
  const touched = new Set([move.fromColumn, move.toColumn]);
  return columns.map((column) => {
    if (!touched.has(column.id)) return column;
    if (!column.sections) return { ...column, items: readBoardListItems(next, readBoardListKey(column.id, undefined)) };
    const sections = column.sections.map((section) => ({
      ...section,
      items: readBoardListItems(next, readBoardListKey(column.id, section.id)),
    }));
    return { ...column, sections };
  });
}

// A section's move on a `Board`: from one sectioned column and place to another (or the same) column and place.
// `fromIndex` counts among the column's sections. `toIndex` is the section's index once it has moved, or, when
// `toColumn` is a column of cards that takes sections, the index among its cards where the section's cards start.
export interface BoardSectionMove {
  readonly id: string;
  readonly fromColumn: string;
  readonly toColumn: string;
  readonly fromIndex: number;
  readonly toIndex: number;
}

// The shape `applyBoardSectionMove` reads: a column with sections, or a column of cards that takes a section's cards.
export interface BoardSectionColumn<S extends { readonly id: string; readonly items?: readonly string[] } = { readonly id: string; readonly items?: readonly string[] }> {
  readonly id: string;
  readonly items?: readonly string[];
  readonly sections?: readonly S[];
}

function clampIndex(index: number, length: number): number {
  return Math.min(Math.max(index, 0), length);
}

// The columns after a section's move, as new objects; the input is not changed. Into a column of sections the section
// lands at `toIndex`; into a column of cards its cards land as cards at `toIndex` and the section is gone. A move whose
// section is not where it says, or whose target column holds neither sections nor cards, returns the columns unchanged.
export function applyBoardSectionMove<T extends BoardSectionColumn>(columns: readonly T[], move: BoardSectionMove): T[] {
  const from = columns.find((column) => column.id === move.fromColumn)?.sections;
  const target = columns.find((column) => column.id === move.toColumn);
  const section = from?.[move.fromIndex];
  const isIntoCards = target?.sections === undefined && target?.items !== undefined;
  if (!from || !target || section?.id !== move.id || (!target.sections && !isIntoCards)) return [...columns];
  return columns.map((column) => {
    if (column.id !== move.fromColumn && column.id !== move.toColumn) return column;
    if (isIntoCards && column.id === move.toColumn) {
      const items = [...(column.items ?? [])];
      items.splice(clampIndex(move.toIndex, items.length), 0, ...(section.items ?? []));
      return { ...column, items };
    }
    const sections = (column.sections ?? []).filter((entry) => column.id !== move.fromColumn || entry !== section);
    if (column.id === move.toColumn) sections.splice(clampIndex(move.toIndex, sections.length), 0, section);
    return { ...column, sections };
  });
}
