// A list on a `Board`: a column of cards, or one section of a column. Its key is unique for any pair of ids.
export function readBoardListKey(column: string, section: string | undefined): string {
  return JSON.stringify(section === undefined ? [column] : [column, section]);
}

// A list's cards in an order keyed by list; a list the order does not hold has none.
export function readBoardListItems(order: Readonly<Record<string, readonly string[]>>, key: string): readonly string[] {
  return order[key] ?? [];
}
