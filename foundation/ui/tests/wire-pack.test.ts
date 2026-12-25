import { describe, expect, expectTypeOf, it } from "vitest";
import { packColumns, packRows, unpackColumns, unpackRows } from "../src/index.js";

interface Series {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  readonly amount: number | null;
}

interface Point {
  readonly date: string;
  readonly total: number | null;
  readonly series: readonly Series[];
  readonly notes: readonly { readonly kind: string; readonly meta: { readonly tone: string }; readonly text: string }[];
}

const SERIES = [
  { id: "a", label: "Alpha", color: "accent" },
  { id: "b", label: "Beta", color: "muted" },
];

const POINTS: Point[] = [
  {
    date: "2026-01-01",
    total: 3,
    series: SERIES.map((identity, index) => ({ ...identity, amount: index + 1 })),
    notes: [{ kind: "info", meta: { tone: "calm" }, text: "first" }],
  },
  {
    date: "2026-02-01",
    total: null,
    series: SERIES.map((identity) => ({ ...identity, amount: null })),
    notes: [],
  },
  { date: "2026-03-01", total: 0, series: [], notes: [{ kind: "info", meta: { tone: "calm" }, text: "third" }] },
];

describe("packRows", () => {
  it("round-trips rows with several list fields, empty lists, nulls and nested objects", () => {
    const packed = packRows(POINTS, { lists: { series: ["amount"], notes: ["text"] } });
    expect(unpackRows(packed)).toEqual(POINTS);
  });

  it("sends each distinct identity once", () => {
    const packed = packRows(POINTS, { lists: { series: ["amount"], notes: ["text"] } });
    expect(packed.lists.map((list) => list.legend)).toEqual([SERIES, [{ kind: "info", meta: { tone: "calm" } }]]);
    expect(packed.lists[0]?.items).toEqual([[0, 1, 1, 2], [0, null, 1, null], []]);
  });

  it("leaves out the dropped keys and nothing else", () => {
    const rows = [{ id: 1, secret: "x", items: [{ name: "n", value: 1 }] }];
    const unpacked = unpackRows(packRows(rows, { drop: ["secret"], lists: { items: ["value"] } }));
    expect(unpacked).toEqual([{ id: 1, items: [{ name: "n", value: 1 }] }]);
  });

  it("compares identities by content, whatever the order of their keys", () => {
    const rows = [
      { items: [{ id: "a", label: "A", value: 1 }] },
      { items: [{ label: "A", id: "a", value: 2 }] },
    ];
    const packed = packRows(rows, { lists: { items: ["value"] } });
    expect(packed.lists[0]?.legend).toHaveLength(1);
    expect(unpackRows(packed)).toEqual(rows);
  });

  it("is plain JSON", () => {
    const packed = packRows(POINTS, { lists: { series: ["amount"], notes: ["text"] } });
    const sent = JSON.parse(JSON.stringify(packed)) as typeof packed;
    expect(sent).toEqual(packed);
    expect(unpackRows(sent)).toEqual(POINTS);
  });

  it("returns an empty list for no rows", () => {
    expect(unpackRows(packRows([] as Point[], { lists: { series: ["amount"] } }))).toEqual([]);
  });

  it("names the row and the key when a list field is not a list", () => {
    const rows = [{ items: [] }, { items: null }] as unknown as { items: { value: number }[] }[];
    expect(() => packRows(rows, { lists: { items: ["value"] } })).toThrow('packRows: row 1 field "items" is not a list');
  });

  it("keeps the row type through the wire form", () => {
    const packed = packRows(POINTS, { lists: { series: ["amount"] } });
    expectTypeOf(unpackRows(packed)).toEqualTypeOf<Point[]>();
    // Never called: the type checker holds the spec to the row's list fields and their item keys.
    const misuse = (): void => {
      // @ts-expect-error: `date` is not a list field
      packRows(POINTS, { lists: { date: ["x"] } });
      // @ts-expect-error: `missing` is not a key of a series item
      packRows(POINTS, { lists: { series: ["missing"] } });
    };
    expect(misuse).toBeTypeOf("function");
  });
});

describe("packColumns", () => {
  it("round-trips flat rows and sends every key once", () => {
    const rows: { id: number; name: string; amount: number | null }[] = [
      { id: 1, name: "a", amount: null },
      { id: 2, name: "b", amount: 5 },
    ];
    const packed = packColumns(rows);
    expect(packed).toEqual({ keys: ["id", "name", "amount"], cells: [[1, "a", null], [2, "b", 5]] });
    expect(unpackColumns(JSON.parse(JSON.stringify(packed)) as typeof packed)).toEqual(rows);
    expectTypeOf(unpackColumns(packed)).toEqualTypeOf<{ id: number; name: string; amount: number | null }[]>();
  });

  it("keeps a key only a later row has, with null where a row lacks it", () => {
    const rows: { id: number; note?: string }[] = [{ id: 1 }, { id: 2, note: "x" }];
    const packed = packColumns(rows);
    expect(packed.keys).toEqual(["id", "note"]);
    expect(unpackColumns(packed)).toEqual([{ id: 1, note: null }, { id: 2, note: "x" }]);
  });

  it("packs no rows to no keys", () => {
    expect(packColumns([])).toEqual({ keys: [], cells: [] });
    expect(unpackColumns(packColumns([]))).toEqual([]);
  });
});
