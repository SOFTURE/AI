// The reader of a packed tree, for the client side. Server-safe, no React. The packer is `wire-tree-pack.ts`, a
// separate module, so a client bundle that only reads carries only this file.
//
// The form is `{ p, s, n, r }`: `p` the primitives, most referenced first; `s` the shapes (an object's keys, written
// once); `n` the nodes, each referring only to earlier nodes; `r` the root. A ref is an integer: `ref >= 0` reads
// `p[ref]`, `ref < 0` reads node `-ref - 1`. Node kinds, by their first element:
//   [0, ref…]                              an array
//   [1, keyRef, valueRef, …]               a record (its keys as primitive refs)
//   [2, shape, ref…]                       an object, values in the shape's key order
//   [3, base, shape, position, ref, …]     an object written against node `base`: the listed positions of the shape
//                                          carry their own values, every other key reads the base's value

import {
  WIRE_NODE_ARRAY,
  WIRE_NODE_DELTA,
  WIRE_NODE_RECORD,
  WIRE_NODE_SHAPED,
} from "./wire-tree-kinds.js";

/** A JSON primitive as the packed form stores it. */
export type WirePrimitive = string | number | boolean | null;

/** The packed form of `Value`, from `packWire`. A plain JSON value. */
export interface PackedWire<Value> {
  /** Primitives, most referenced first. */
  readonly p: readonly WirePrimitive[];
  /** Shapes: an object's keys in their order, once. */
  readonly s: readonly (readonly string[])[];
  /** Nodes; a node refers only to earlier nodes. */
  readonly n: readonly (readonly number[])[];
  /** The root ref. */
  readonly r: number;
  /** Type only: what {@link unpackWire} gives back. Never set. */
  readonly valueType?: Value;
}

declare const wireTextValue: unique symbol;

/** The packed form of `Value` as one JSON text, from `packWireText`. A string, so React copies it as one chunk. */
export type WireText<Value> = string & { readonly [wireTextValue]?: Value };

/**
 * Rebuilds the value {@link PackedWire} holds. `JSON.stringify` of the result equals `JSON.stringify` of the packed
 * value, key order included. Equal parts come back as one shared object: do not change the result in place.
 * Throws an `Error` naming `unpackWire` when `packed` is not a packed form.
 */
export function unpackWire<Value>(packed: PackedWire<Value>): Value {
  const form: unknown = packed;
  if (form === null || typeof form !== "object" || Array.isArray(form)) {
    throw invalid("the packed form is not an object");
  }
  const {
    p: primitives,
    s: shapes,
    n: nodes,
    r: root,
  } = form as Record<string, unknown>;
  if (
    !Array.isArray(primitives) ||
    !Array.isArray(shapes) ||
    !Array.isArray(nodes)
  ) {
    throw invalid("p, s and n must be arrays");
  }
  primitives.forEach((primitive: unknown, index) => {
    if (!isWirePrimitive(primitive)) {
      throw invalid(`p[${index}] is not a JSON primitive`);
    }
  });
  shapes.forEach((shape: unknown, index) => {
    if (
      !Array.isArray(shape) ||
      !shape.every(
        (key: unknown) => typeof key === "string" && key !== "__proto__",
      )
    ) {
      throw invalid(`s[${index}] is not a list of keys`);
    }
  });

  const built: unknown[] = [];
  const read = (ref: unknown, nodeCount: number): unknown => {
    if (typeof ref !== "number" || !Number.isInteger(ref)) {
      throw invalid(`ref ${String(ref)} is not an integer`);
    }
    if (ref >= 0) {
      if (ref >= primitives.length) {
        throw invalid(`ref ${ref} is past the primitives`);
      }
      return primitives[ref];
    }
    const nodeIndex = -ref - 1;
    if (nodeIndex >= nodeCount) {
      throw invalid(`ref ${ref} names a node that is not built yet`);
    }
    return built[nodeIndex];
  };

  nodes.forEach((node: unknown, index) => {
    built.push(
      buildNode({
        node,
        index,
        shapes: shapes as readonly (readonly string[])[],
        built,
        read,
      }),
    );
  });

  // The packer built this form from `Value`; the round-trip tests hold the two modules to each other.
  return read(root, built.length) as Value;
}

/**
 * Parses and rebuilds a text from `packWireText`. Throws an `Error` naming `unpackWire` when the text is not a packed
 * form (not JSON, or JSON of another shape), so the caller can fall back.
 */
export function unpackWireText<Value>(text: WireText<Value>): Value {
  let packed: unknown;
  try {
    packed = JSON.parse(text);
  } catch (error) {
    throw invalid(
      `the text is not JSON (${error instanceof Error ? error.message : String(error)})`,
    );
  }
  return unpackWire(packed as PackedWire<Value>);
}

interface NodeInput {
  readonly node: unknown;
  readonly index: number;
  readonly shapes: readonly (readonly string[])[];
  readonly built: readonly unknown[];
  readonly read: (ref: unknown, nodeCount: number) => unknown;
}

function buildNode({ node, index, shapes, built, read }: NodeInput): unknown {
  if (!Array.isArray(node) || node.length === 0) {
    throw invalid(`n[${index}] is not a node`);
  }
  const entries = node as readonly unknown[];
  const readHere = (ref: unknown): unknown => read(ref, index);

  switch (entries[0]) {
    case WIRE_NODE_ARRAY:
      return entries.slice(1).map(readHere);
    case WIRE_NODE_RECORD: {
      if (entries.length % 2 === 0) {
        throw invalid(`n[${index}] has a key without a value`);
      }
      const record: Record<string, unknown> = {};
      for (let offset = 1; offset < entries.length; offset += 2) {
        const key = readHere(entries[offset]);
        if (typeof key !== "string" || key === "__proto__") {
          throw invalid(`n[${index}] has a key that is not a string`);
        }
        record[key] = readHere(entries[offset + 1]);
      }
      return record;
    }
    case WIRE_NODE_SHAPED: {
      const shape = getShape(shapes, entries[1], index);
      if (entries.length !== shape.length + 2) {
        throw invalid(`n[${index}] does not match its shape`);
      }
      const object: Record<string, unknown> = {};
      shape.forEach((key, position) => {
        object[key] = readHere(entries[position + 2]);
      });
      return object;
    }
    case WIRE_NODE_DELTA:
      return buildDelta({ entries, index, shapes, built, readHere });
    default:
      throw invalid(`n[${index}] has an unknown kind`);
  }
}

interface DeltaInput {
  readonly entries: readonly unknown[];
  readonly index: number;
  readonly shapes: readonly (readonly string[])[];
  readonly built: readonly unknown[];
  readonly readHere: (ref: unknown) => unknown;
}

function buildDelta({
  entries,
  index,
  shapes,
  built,
  readHere,
}: DeltaInput): Record<string, unknown> {
  const baseIndex = entries[1];
  if (
    typeof baseIndex !== "number" ||
    !Number.isInteger(baseIndex) ||
    baseIndex < 0 ||
    baseIndex >= index
  ) {
    throw invalid(
      `n[${index}] is written against a node that is not built yet`,
    );
  }
  const base = built[baseIndex];
  if (base === null || typeof base !== "object" || Array.isArray(base)) {
    throw invalid(
      `n[${index}] is written against a node that is not an object`,
    );
  }
  const shape = getShape(shapes, entries[2], index);
  if (entries.length % 2 === 0) {
    throw invalid(`n[${index}] has a position without a value`);
  }
  const own = new Map<number, unknown>();
  for (let offset = 3; offset < entries.length; offset += 2) {
    const position = entries[offset];
    if (
      typeof position !== "number" ||
      !Number.isInteger(position) ||
      position < 0 ||
      position >= shape.length
    ) {
      throw invalid(`n[${index}] lists a position outside its shape`);
    }
    own.set(position, readHere(entries[offset + 1]));
  }

  const baseObject = base as Record<string, unknown>;
  const object: Record<string, unknown> = {};
  shape.forEach((key, position) => {
    if (own.has(position)) {
      object[key] = own.get(position);
    } else if (Object.hasOwn(baseObject, key)) {
      object[key] = baseObject[key];
    } else {
      throw invalid(`n[${index}] reads "${key}" from a node that lacks it`);
    }
  });
  return object;
}

function getShape(
  shapes: readonly (readonly string[])[],
  shapeIndex: unknown,
  nodeIndex: number,
): readonly string[] {
  const shape =
    typeof shapeIndex === "number" && Number.isInteger(shapeIndex)
      ? shapes[shapeIndex]
      : undefined;
  if (shape === undefined) {
    throw invalid(`n[${nodeIndex}] names a shape that does not exist`);
  }
  return shape;
}

function isWirePrimitive(value: unknown): value is WirePrimitive {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function invalid(reason: string): Error {
  return new Error(`unpackWire: not a packed form: ${reason}`);
}
