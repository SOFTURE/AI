import { describe, expect, expectTypeOf, it } from "vitest";
import {
  packWire,
  packWireText,
  unpackWire,
  unpackWireText,
  type PackedWire,
  type WireText,
} from "../src/index.js";

function roundTrip(value: unknown): unknown {
  return unpackWireText(packWireText(value));
}

function expectLossless(value: unknown): void {
  expect(JSON.stringify(roundTrip(value))).toBe(JSON.stringify(value));
  expect(JSON.stringify(unpackWire(packWire(value)))).toBe(
    JSON.stringify(value),
  );
}

/** A small deterministic generator (mulberry32), so the seeded value is the same on every run. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function countOccurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe("packWire round trip", () => {
  it.each([
    ["a string", "text"],
    ["an empty string", ""],
    ["a number", 42.5],
    ["a negative number", -7],
    ["zero", 0],
    ["true", true],
    ["false", false],
    ["null", null],
    ["an empty array", []],
    ["an empty object", {}],
    ["an array of every primitive", ["a", 1, true, false, null, "", 0]],
  ])("keeps %s at the root", (_name, value) => {
    expectLossless(value);
  });

  it("keeps every JSON type nested", () => {
    expectLossless({
      text: "a",
      number: 1.25,
      isOn: true,
      isOff: false,
      nothing: null,
      list: [[], {}, [1, [2, [3]]], { deep: { deeper: { deepest: "x" } } }],
      empty: { list: [], object: {}, text: "" },
    });
  });

  it("keeps key order, integer-like keys included, and a missing key missing", () => {
    const value = {
      items: [
        { z: 1, a: 2, m: 3 },
        { a: 2, z: 1 },
        { m: 3, z: 1, a: 2 },
        { "10": "ten", b: "b", "2": "two", a: "a" },
      ],
    };
    const unpacked = roundTrip(value) as typeof value;

    expect(JSON.stringify(unpacked)).toBe(JSON.stringify(value));
    expect(Object.keys(unpacked.items[1] as object)).toEqual(["a", "z"]);
    expect("m" in (unpacked.items[1] as object)).toBe(false);
  });

  it("leaves out object properties holding undefined, as JSON.stringify does", () => {
    const value = { a: 1, b: undefined, c: { d: undefined, e: 2 } };

    expect(roundTrip(value)).toEqual({ a: 1, c: { e: 2 } });
    expect(JSON.stringify(roundTrip(value))).toBe(JSON.stringify(value));
  });

  it("writes -0 as 0, as JSON does", () => {
    expect(JSON.stringify(roundTrip({ a: -0, b: 0 }))).toBe('{"a":0,"b":0}');
  });

  it("keeps strings and numbers that look like refs", () => {
    expectLossless({
      refs: [
        "-1",
        "0",
        "1",
        -1,
        0,
        1,
        "[0]",
        "$.a",
        "p",
        "n",
        "r",
        "s",
        "__proto",
      ],
    });
    expectLossless(["-1", -1, "0", 0]);
  });

  it("keeps a record keyed by ids whose keys are also values", () => {
    expectLossless({
      ids: ["a", "b"],
      byId: { a: { label: "A" }, b: { label: "B" } },
      "": { label: "" },
    });
  });
});

describe("packWire sharing", () => {
  it("writes equal parts once and gives them back as one object", () => {
    const tag = { key: "t1", label: "Urgent", color: "red" };
    const value = {
      list: [{ ...tag }, { ...tag }],
      byId: { first: { ...tag }, second: { ...tag } },
    };
    const packed = packWire(value);
    const unpacked = unpackWire(packed);

    expect(unpacked).toEqual(value);
    expect(unpacked.byId.first).toBe(unpacked.byId.second);
    expect(unpacked.list[0]).toBe(unpacked.byId.first);
    expect(countOccurrences(JSON.stringify(packed), '"Urgent"')).toBe(1);
  });

  it("writes an object's keys once per shape", () => {
    const value = Array.from({ length: 50 }, (_, index) => ({
      alpha: index,
      beta: `b${index}`,
      gamma: index % 2 === 0,
    }));
    const text = packWireText(value);

    expect(countOccurrences(text, '"alpha"')).toBe(1);
    expect(countOccurrences(text, '"gamma"')).toBe(1);
    expectLossless(value);
  });

  it("writes an object against the first one with its identity, by the fields that differ", () => {
    const item = {
      key: "item-1",
      name: "A long name that should be written once",
      group: "north",
      amount: 10,
      isDone: false,
    };
    const value = {
      list: [item],
      board: [{ ...item, amount: 11 }],
      calendar: [{ ...item, isDone: true }],
    };
    const packed = packWire(value);
    const text = JSON.stringify(packed);

    expect(countOccurrences(text, "should be written once")).toBe(1);
    expect(packed.n.some((node) => node[0] === 3)).toBe(true);
    expect(JSON.stringify(unpackWire(packed))).toBe(JSON.stringify(value));
  });

  it("writes a record's value against the object its key names", () => {
    const item = {
      key: "item-1",
      name: "Named once",
      group: "north",
      amount: 10,
    };
    const value = {
      list: [item],
      byKey: { "item-1": { name: "Named once", group: "north", amount: 12 } },
    };
    const packed = packWire(value);

    expect(packed.n.some((node) => node[0] === 3)).toBe(true);
    expect(JSON.stringify(unpackWire(packed))).toBe(JSON.stringify(value));
  });

  it("keeps an object written against an earlier one when it has a key the earlier one lacks", () => {
    const value = [
      { key: "k", a: "same", b: "same", c: "same" },
      { key: "k", a: "same", b: "same", c: "same", extra: "new" },
      { key: "k", a: "same", c: "same" },
    ];

    expectLossless(value);
  });

  it("handles an object nested inside the object it would be written against", () => {
    const value = {
      key: "outer",
      label: "outer label",
      child: { key: "outer", label: "outer label", note: "inner" },
      list: [{ key: "outer", label: "outer label", child: null }],
    };

    expectLossless(value);
  });

  it("does not write against identities when identityKey is null", () => {
    const item = {
      key: "item-1",
      name: "A",
      group: "north",
      amount: 10,
      isDone: false,
    };
    const packed = packWire([item, { ...item, amount: 11 }], {
      identityKey: null,
    });

    expect(packed.n.some((node) => node[0] === 3)).toBe(false);
    expect(unpackWire(packed)).toEqual([item, { ...item, amount: 11 }]);
  });

  it("uses another identity key when asked", () => {
    const item = {
      id: "item-1",
      name: "Written once by id",
      group: "north",
      amount: 10,
      isDone: false,
    };
    const packed = packWire([item, { ...item, amount: 11 }], {
      identityKey: "id",
    });

    expect(packed.n.some((node) => node[0] === 3)).toBe(true);
    expect(unpackWire(packed)).toEqual([item, { ...item, amount: 11 }]);
  });

  it("refers to the most used primitives with the shortest refs", () => {
    const value = ["rare", ...Array.from({ length: 20 }, () => "common")];
    const packed = packWire(value);

    expect(packed.p[0]).toBe("common");
  });

  it("round-trips a seeded 600-item view and writes every name once", () => {
    const random = createRandom(2120);
    const groups = ["north", "south", "east", "west"];
    const items = Array.from({ length: 600 }, (_, index) => ({
      key: `item-${index}`,
      name: `Item name number ${index}`,
      group: groups[Math.floor(random() * groups.length)],
      amount: Math.round(random() * 10_000) / 100,
      tags: random() > 0.5 ? [{ key: "tag-a", label: "Tag A" }] : [],
      ...(random() > 0.7 ? { note: `Note ${index}` } : {}),
    }));
    const view = {
      list: items,
      marks: items
        .filter((_, index) => index % 3 === 0)
        .map((item) => ({ ...item, isMarked: true })),
      days: {
        "2026-12-26": items.slice(0, 200).map((item) => ({ ...item })),
        "2026-12-27": items
          .slice(200, 400)
          .map((item) => ({ ...item, amount: item.amount + 1 })),
      },
      byKey: Object.fromEntries(
        items
          .slice(0, 100)
          .map((item) => [
            item.key,
            { group: item.group, amount: item.amount },
          ]),
      ),
    };
    const text = packWireText(view);

    expect(JSON.stringify(unpackWireText(text))).toBe(JSON.stringify(view));
    for (const index of [0, 1, 299, 599]) {
      expect(countOccurrences(text, `"Item name number ${index}"`)).toBe(1);
    }
    expect(text.length).toBeLessThan(JSON.stringify(view).length / 2);
  });

  it("packs repeated nested data smaller than plain JSON", () => {
    const series = [
      { id: "a", label: "Alpha", color: "accent" },
      { id: "b", label: "Beta", color: "muted" },
    ];
    const points = Array.from({ length: 30 }, (_, index) => ({
      date: `2026-01-${String(index + 1).padStart(2, "0")}`,
      series: series.map((identity) => ({ ...identity, amount: index })),
    }));

    expect(packWireText(points).length).toBeLessThan(
      JSON.stringify(points).length,
    );
  });
});

describe("packWire refusals", () => {
  class Point {
    constructor(readonly x: number) {}
  }
  const cyclic: Record<string, unknown> = { a: 1 };
  cyclic["self"] = { back: cyclic };
  const withProto = JSON.parse(
    '{"ok":1,"__proto__":{"polluted":true}}',
  ) as unknown;
  const holed = [1, , 3]; // eslint-disable-line no-sparse-arrays -- the hole is what this case checks

  it.each([
    ["a Date", { when: new Date(0) }, "$.when is a Date"],
    ["a Map", { list: [new Map()] }, "$.list[0] is a Map"],
    ["a class instance", { point: new Point(1) }, "$.point is a Point"],
    ["a function", { run: () => 1 }, "$.run is a function"],
    ["a symbol", [Symbol("s")], "$[0] is a symbol"],
    ["a bigint", { big: 1n }, "$.big is a bigint"],
    ["NaN", { "odd key": Number.NaN }, '$["odd key"] is NaN'],
    ["Infinity", [Infinity], "$[0] is Infinity"],
    ["undefined at the root", undefined, "$ is a undefined"],
    ["undefined in an array", [undefined], "$[0] is a undefined"],
    ["an array hole", holed, "$[1] is an array hole"],
    ["a cycle", cyclic, "$.self.back is a cycle"],
    ["__proto__ as a key", withProto, "$.__proto__ is the key __proto__"],
  ])("refuses %s with a TypeError naming the path", (_name, value, message) => {
    expect(() => packWire(value)).toThrow(TypeError);
    expect(() => packWire(value)).toThrow(
      `packWire: ${message}, not plain JSON`,
    );
  });

  it("accepts an object without a prototype", () => {
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, {
      a: 1,
    });

    expect(roundTrip({ bare })).toEqual({ bare: { a: 1 } });
  });

  it("accepts the same object twice when it is not a cycle", () => {
    const shared = { a: 1 };

    expect(roundTrip([shared, { inner: shared }])).toEqual([
      { a: 1 },
      { inner: { a: 1 } },
    ]);
  });
});

describe("unpackWire on a text that is not a packed form", () => {
  it.each([
    ["not JSON", "{not json"],
    ["a JSON array", "[1,2]"],
    ["missing tables", '{"p":[],"r":0}'],
    ["a ref past the primitives", '{"p":["a"],"s":[],"n":[],"r":1}'],
    ["a node ref not built yet", '{"p":[],"s":[],"n":[[0,-2],[0]],"r":-1}'],
    ["an unknown node kind", '{"p":[],"s":[],"n":[[9]],"r":-1}'],
    ["a node that is not an array", '{"p":[],"s":[],"n":[5],"r":-1}'],
    ["a shape that does not exist", '{"p":[1],"s":[],"n":[[2,0,0]],"r":-1}'],
    [
      "a node that does not match its shape",
      '{"p":[1],"s":[["a","b"]],"n":[[2,0,0]],"r":-1}',
    ],
    [
      "a shape with __proto__",
      '{"p":[1],"s":[["__proto__"]],"n":[[2,0,0]],"r":-1}',
    ],
    [
      "a record key that is not a string",
      '{"p":[1],"s":[],"n":[[1,0,0]],"r":-1}',
    ],
    [
      "a record key __proto__",
      '{"p":["__proto__",1],"s":[],"n":[[1,0,1]],"r":-1}',
    ],
    ["a record key without a value", '{"p":["a"],"s":[],"n":[[1,0]],"r":-1}'],
    ["a primitive that is an object", '{"p":[{}],"s":[],"n":[],"r":0}'],
    ["a fractional ref", '{"p":["a"],"s":[],"n":[],"r":0.5}'],
    [
      "a delta against a later node",
      '{"p":[1],"s":[["a"]],"n":[[3,0,0,0,0]],"r":-1}',
    ],
    [
      "a delta against an array",
      '{"p":[1],"s":[["a"]],"n":[[0],[3,0,0,0,0]],"r":-2}',
    ],
    [
      "a delta position outside its shape",
      '{"p":[1],"s":[["a"]],"n":[[2,0,0],[3,0,0,4,0]],"r":-2}',
    ],
    [
      "a delta reading a key its base lacks",
      '{"p":[1],"s":[["a"],["b"]],"n":[[2,0,0],[3,0,1]],"r":-2}',
    ],
  ])("throws an error naming the operation for %s", (_name, text) => {
    expect(() => unpackWireText(text)).toThrow(
      /^unpackWire: not a packed form: /,
    );
  });

  it("throws for a value that is not an object", () => {
    expect(() => unpackWire(null as unknown as PackedWire<unknown>)).toThrow(
      "unpackWire: not a packed form",
    );
  });
});

describe("packWire types", () => {
  it("carries the value type through the packed form and the text", () => {
    interface View {
      readonly items: readonly {
        readonly key: string;
        readonly amount: number;
      }[];
    }
    const view: View = { items: [{ key: "a", amount: 1 }] };
    const text = packWireText(view);

    expectTypeOf(text).toEqualTypeOf<WireText<View>>();
    expectTypeOf(text).toMatchTypeOf<string>();
    expectTypeOf(unpackWireText(text)).toEqualTypeOf<View>();
    expectTypeOf(unpackWire(packWire(view))).toEqualTypeOf<View>();
  });
});
