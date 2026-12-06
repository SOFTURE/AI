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
// `fromIndex` and `toIndex` count among the column's sections; `toIndex` is the section's index once it has moved.
export interface BoardSectionMove {
  readonly id: string;
  readonly fromColumn: string;
  readonly toColumn: string;
  readonly fromIndex: number;
  readonly toIndex: number;
}

// The shape `applyBoardSectionMove` reads: a column with sections; a column of cards takes no section.
export interface BoardSectionColumn<S extends { readonly id: string } = { readonly id: string }> {
  readonly id: string;
  readonly sections?: readonly S[];
}

// The columns after a section's move, as new objects; the input is not changed. A move whose section is not where it
// says, or whose target column holds no sections, returns the columns unchanged.
export function applyBoardSectionMove<T extends BoardSectionColumn>(columns: readonly T[], move: BoardSectionMove): T[] {
  const from = columns.find((column) => column.id === move.fromColumn)?.sections;
  const to = columns.find((column) => column.id === move.toColumn)?.sections;
  const section = from?.[move.fromIndex];
  if (!from || !to || section?.id !== move.id) return [...columns];
  return columns.map((column) => {
    if (column.id !== move.fromColumn && column.id !== move.toColumn) return column;
    const sections = (column.sections ?? []).filter((entry) => column.id !== move.fromColumn || entry !== section);
    if (column.id === move.toColumn) sections.splice(Math.min(Math.max(move.toIndex, 0), sections.length), 0, section);
    return { ...column, sections };
  });
}
