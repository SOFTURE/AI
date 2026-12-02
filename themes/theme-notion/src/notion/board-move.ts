// A card's move on a `Board`: from one column and place to another (or the same) column and place. `toIndex` is the
// card's index in `toColumn` once it has moved.
export interface BoardMove {
  readonly id: string;
  readonly fromColumn: string;
  readonly toColumn: string;
  readonly fromIndex: number;
  readonly toIndex: number;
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
