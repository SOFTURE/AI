// Rows for a client component, without what repeats. Server-safe, no React.
//
// A server component that hands a client component a list of rows pays for every byte twice: React serializes the
// props into the page, and the browser parses them before it can hydrate. Rows repeat themselves: a chart point that
// lists forty series with id, label and colour next to the one amount that differs. `packRows` sends each distinct
// identity once, in a legend, and the rows as flat tuples of `legend index, value, value…`; `unpackRows` rebuilds the
// rows in the browser. `packColumns` does the same for the keys of flat records. Nothing is rounded or renamed:
// `unpackRows(packRows(rows, spec))` equals `rows` without the dropped keys, and the packed form is plain JSON.

/** One packed list field: the identities its items repeat, and per row the items as flat tuples. */
export interface PackedList {
  /** The row's key that held the list. */
  readonly key: string;
  /** The item keys whose values differ from row to row, in tuple order. */
  readonly values: readonly string[];
  /** Each distinct rest of an item (everything but `values`), once. */
  readonly legend: readonly Record<string, unknown>[];
  /** Per row: `legend index, value…` for every item, flattened. */
  readonly items: readonly (readonly unknown[])[];
}

/** The wire form of `Row[]`, from {@link packRows}. A plain JSON value. */
export interface PackedRows<Row> {
  readonly rows: readonly Record<string, unknown>[];
  readonly lists: readonly PackedList[];
  /** Type only: what {@link unpackRows} gives back. Never set. */
  readonly rowType?: Row;
}

/** The keys of `Row` that hold a list of records. */
type ListKey<Row> = {
  [Key in keyof Row]-?: Row[Key] extends readonly object[] ? Key : never;
}[keyof Row];

type ListItem<List> = List extends readonly (infer Item)[] ? Item : never;

export interface PackSpec<Row> {
  /**
   * Keys left out of the wire form: fields the client component does not read. Plain strings, because the usual case
   * is a field the row's declared type already hides while the object still carries it.
   */
  readonly drop?: readonly string[];
  /** For each list field to pack: the item keys that change from row to row. Everything else goes to the legend. */
  readonly lists: { readonly [Key in ListKey<Row>]?: readonly (keyof ListItem<Row[Key]> & string)[] };
}

/** Packs rows for a client component: each list field's repeated item identities go to a legend, sent once. */
export function packRows<Row extends object>(rows: readonly Row[], spec: PackSpec<Row>): PackedRows<Row> {
  const listEntries = Object.entries(spec.lists).filter(
    (entry): entry is [string, readonly string[]] => entry[1] !== undefined,
  );
  const leftOut = new Set([...(spec.drop ?? []), ...listEntries.map(([key]) => key)]);

  return {
    rows: rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !leftOut.has(key)))),
    lists: listEntries.map(([key, values]) => packList(rows, key, values)),
  };
}

function packList(rows: readonly object[], key: string, values: readonly string[]): PackedList {
  const legend: Record<string, unknown>[] = [];
  const indexByIdentity = new Map<string, number>();

  const items = rows.map((row, rowIndex) => {
    const list: unknown = (row as Record<string, unknown>)[key];
    if (!Array.isArray(list)) {
      throw new Error(`packRows: row ${rowIndex} field "${key}" is not a list`);
    }
    const flat: unknown[] = [];

    for (const item of list as readonly Record<string, unknown>[]) {
      const identity = Object.fromEntries(Object.entries(item).filter(([name]) => !values.includes(name)));
      const identityKey = getCanonicalJson(identity);
      let index = indexByIdentity.get(identityKey);

      if (index === undefined) {
        index = legend.length;
        legend.push(identity);
        indexByIdentity.set(identityKey, index);
      }

      flat.push(index, ...values.map((name) => item[name]));
    }

    return flat;
  });

  return { key, values, legend, items };
}

/** JSON with object keys sorted at every depth, so equal identities get one key whatever their key order. */
function getCanonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    nested !== null && typeof nested === "object" && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)))
      : nested,
  );
}

/** Rebuilds the rows {@link packRows} packed. */
export function unpackRows<Row>(packed: PackedRows<Row>): Row[] {
  return packed.rows.map((row, rowIndex) => {
    const unpacked: Record<string, unknown> = { ...row };

    for (const { key, values, legend, items } of packed.lists) {
      const flat = items[rowIndex] ?? [];
      const stride = values.length + 1;
      const list: Record<string, unknown>[] = [];

      for (let offset = 0; offset < flat.length; offset += stride) {
        const item: Record<string, unknown> = { ...legend[flat[offset] as number] };
        values.forEach((name, valueIndex) => {
          item[name] = flat[offset + 1 + valueIndex];
        });
        list.push(item);
      }

      unpacked[key] = list;
    }

    // The packer built this shape from `Row[]`; the round-trip tests hold the two functions to each other.
    return unpacked as Row;
  });
}

/**
 * The wire form of flat rows, from {@link packColumns}: every key once, each row as a tuple of its values in key
 * order. A plain JSON value.
 */
export interface PackedColumns<Row> {
  readonly keys: readonly string[];
  readonly cells: readonly (readonly unknown[])[];
  /** Type only: what {@link unpackColumns} gives back. Never set. */
  readonly rowType?: Row;
}

/**
 * Packs flat rows: the keys of every row, in first-seen order, once. A row that lacks a key, or holds `undefined`
 * there, gets `null` (JSON has no `undefined`), so it reads back as `null`.
 */
export function packColumns<Row extends object>(rows: readonly Row[]): PackedColumns<Row> {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];

  return {
    keys,
    cells: rows.map((row) => keys.map((key) => (row as Record<string, unknown>)[key] ?? null)),
  };
}

/** Rebuilds the rows {@link packColumns} packed. */
export function unpackColumns<Row>(packed: PackedColumns<Row>): Row[] {
  return packed.cells.map(
    // The packer built the tuples from `Row[]`; the round-trip tests hold the two functions to each other.
    (cells) => Object.fromEntries(packed.keys.map((key, index) => [key, cells[index]])) as Row,
  );
}
