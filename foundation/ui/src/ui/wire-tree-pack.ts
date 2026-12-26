// Nested data for a client component, without what repeats. Server-safe, no React. The reader is
// `wire-tree-read.ts`; this module stays on the server.
//
// `packRows` packs one flat list. A screen's view is often a tree: lists, records keyed by id and nested objects that
// name the same entities again and again. `packWire` writes every equal part once (hash-consing over integer codes),
// an object's keys once per shape, and an object with the same identity as an earlier one only by the fields that
// differ. `packWireText` sends the whole form as one JSON text: React's Flight walks every value of a client
// component's props, and one string costs it nothing to walk. Nothing is rounded or reordered:
// `JSON.stringify(unpackWire(packWire(value))) === JSON.stringify(value)`, key order included.

import {
  WIRE_NODE_ARRAY,
  WIRE_NODE_DELTA,
  WIRE_NODE_RECORD,
  WIRE_NODE_SHAPED,
} from "./wire-tree-kinds.js";
import type { PackedWire, WirePrimitive, WireText } from "./wire-tree-read.js";

export interface PackWireOptions {
  /**
   * The key whose string value names an object's identity (default `"key"`). An object with an identity seen before
   * is written against the first object with it, by the fields that differ; so is an object without one that sits
   * under a property named by an identity (a record keyed by id). `null` turns this off.
   */
  readonly identityKey?: string | null;
}

/**
 * Packs plain JSON data for a client component: equal parts once, keys once per shape, repeated entities by their
 * differences. A value that is not plain JSON (a date, a map, a class instance, a function, a symbol, a bigint, a
 * non-finite number, a cycle, an array hole, `__proto__` as a key) throws a `TypeError` naming its path. Object
 * properties holding `undefined` are left out, as `JSON.stringify` does.
 */
export function packWire<Value>(
  value: Value,
  options: PackWireOptions = {},
): PackedWire<Value> {
  const shapeUses = countShapes(value);
  const packer = new Packer(
    shapeUses,
    options.identityKey === undefined ? "key" : options.identityKey,
  );
  const root = packer.encode(value, null);
  return packer.finish(root);
}

/** {@link packWire} as one JSON text, the form to hand a client component as a prop. */
export function packWireText<Value>(
  value: Value,
  options?: PackWireOptions,
): WireText<Value> {
  return JSON.stringify(packWire(value, options));
}

type Path = (string | number)[];

function formatPath(path: Path): string {
  return path.reduce<string>(
    (text, segment) =>
      typeof segment === "number"
        ? `${text}[${segment}]`
        : /^[A-Za-z_$][\w$]*$/.test(segment)
          ? `${text}.${segment}`
          : `${text}[${JSON.stringify(segment)}]`,
    "$",
  );
}

function refuse(path: Path, what: string): TypeError {
  return new TypeError(
    `packWire: ${formatPath(path)} is ${what}, not plain JSON`,
  );
}

function describeObject(value: object): string {
  const name = (
    Object.getPrototypeOf(value) as { constructor?: { name?: string } } | null
  )?.constructor?.name;
  return name ? `a ${name}` : "an object with a custom prototype";
}

/** The own keys `JSON.stringify` writes, in its order. */
function getWrittenKeys(object: Record<string, unknown>): string[] {
  return Object.keys(object).filter((key) => object[key] !== undefined);
}

function getShapeSignature(keys: readonly string[]): string {
  return JSON.stringify(keys);
}

/** Pass 1: checks that the value is plain JSON (the path in every error) and counts the objects of each key list. */
function countShapes(root: unknown): Map<string, number> {
  const uses = new Map<string, number>();
  const checked = new Set<object>();
  const ancestors = new Set<object>();
  const path: Path = [];

  const visit = (input: unknown): void => {
    switch (typeof input) {
      case "string":
      case "boolean":
        return;
      case "number":
        if (!Number.isFinite(input)) {
          throw refuse(path, String(input));
        }
        return;
      case "undefined":
      case "function":
      case "symbol":
      case "bigint":
        throw refuse(path, `a ${typeof input}`);
      default:
        break;
    }
    if (input === null) {
      return;
    }
    // Every other `typeof` returned or threw above.
    const value = input as object;
    if (checked.has(value)) {
      return;
    }
    if (ancestors.has(value)) {
      throw refuse(path, "a cycle");
    }
    ancestors.add(value);

    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) {
        path.push(index);
        if (!(index in value)) {
          throw refuse(path, "an array hole");
        }
        visit(value[index]);
        path.pop();
      }
    } else {
      const prototype: unknown = Object.getPrototypeOf(value);
      if (prototype !== Object.prototype && prototype !== null) {
        throw refuse(path, describeObject(value));
      }
      const object = value as Record<string, unknown>;
      if (Object.hasOwn(object, "__proto__")) {
        path.push("__proto__");
        throw refuse(path, "the key __proto__");
      }
      const keys = getWrittenKeys(object);
      const signature = getShapeSignature(keys);
      uses.set(signature, (uses.get(signature) ?? 0) + 1);
      for (const key of keys) {
        path.push(key);
        visit(object[key]);
        path.pop();
      }
    }

    ancestors.delete(value);
    checked.add(value);
  };

  visit(root);
  return uses;
}

interface Interned {
  readonly content: readonly number[];
  readonly node: number;
}

interface ObjectFields {
  readonly keys: readonly string[];
  readonly refs: readonly number[];
  byKey?: Map<string, number>;
}

/** Pass 2: builds the nodes bottom-up. Primitive refs are provisional (first-seen order) until {@link finish}. */
class Packer {
  private readonly nodes: number[][] = [];
  private readonly interned = new Map<number, Interned[]>();
  private readonly primitives: WirePrimitive[] = [];
  private readonly stringIds = new Map<string, number>();
  private readonly numberIds = new Map<number, number>();
  private readonly literalIds = new Map<boolean | null, number>();
  private readonly shapes: string[][] = [];
  private readonly shapeIds = new Map<string, number>();
  private readonly refByObject = new Map<object, number>();
  private readonly fieldsByNode = new Map<number, ObjectFields>();
  private readonly nodeByIdentity = new Map<string, number>();

  constructor(
    private readonly shapeUses: ReadonlyMap<string, number>,
    private readonly identityKey: string | null,
  ) {}

  encode(value: unknown, parentKey: string | null): number {
    if (value === null || typeof value !== "object") {
      // Pass 1 let only JSON primitives through.
      return this.getPrimitiveRef(value as WirePrimitive);
    }
    const known = this.refByObject.get(value);
    if (known !== undefined) {
      return known;
    }
    const ref = Array.isArray(value)
      ? this.encodeArray(value)
      : this.encodeObject(value as Record<string, unknown>, parentKey);
    this.refByObject.set(value, ref);
    return ref;
  }

  finish(root: number): PackedWire<never> {
    const { order, remap } = this.rankPrimitives(root);
    const mapRef = (ref: number): number =>
      ref >= 0 ? (remap[ref] as number) : ref;

    const nodes = this.nodes.map((node) => {
      const kind = node[0];
      const firstRef = kind === WIRE_NODE_SHAPED ? 2 : 1;
      if (kind !== WIRE_NODE_DELTA) {
        return node.map((entry, index) =>
          index >= firstRef ? mapRef(entry) : entry,
        );
      }
      return node.map((entry, index) =>
        index >= 4 && index % 2 === 0 ? mapRef(entry) : entry,
      );
    });

    return {
      p: order.map((id) => this.primitives[id] as WirePrimitive),
      s: this.shapes,
      n: nodes,
      r: mapRef(root),
    };
  }

  private encodeArray(array: readonly unknown[]): number {
    const content = [WIRE_NODE_ARRAY];
    for (const item of array) {
      content.push(this.encode(item, null));
    }
    return this.intern(content, null);
  }

  private encodeObject(
    object: Record<string, unknown>,
    parentKey: string | null,
  ): number {
    const keys = getWrittenKeys(object);
    const refs = keys.map((key) => this.encode(object[key], key));
    const signature = getShapeSignature(keys);

    let full: number[];
    if ((this.shapeUses.get(signature) ?? 0) > 1) {
      full = [WIRE_NODE_SHAPED, this.getShapeId(signature, keys), ...refs];
    } else {
      full = [WIRE_NODE_RECORD];
      keys.forEach((key, index) => {
        full.push(this.getPrimitiveRef(key), refs[index] as number);
      });
    }

    const existing = this.lookup(full);
    if (existing !== undefined) {
      return existing;
    }

    const ownIdentity =
      this.identityKey === null ? undefined : object[this.identityKey];
    const identity =
      typeof ownIdentity === "string"
        ? ownIdentity
        : this.identityKey === null
          ? null
          : parentKey;
    const base =
      identity === null ? undefined : this.nodeByIdentity.get(identity);
    const delta =
      base === undefined
        ? undefined
        : this.getDelta({ base, keys, refs, signature });

    const ref =
      delta !== undefined && delta.length < full.length
        ? this.intern(delta, full)
        : this.intern(full, null);
    const node = -ref - 1;
    if (!this.fieldsByNode.has(node)) {
      this.fieldsByNode.set(node, { keys, refs });
    }
    if (
      typeof ownIdentity === "string" &&
      !this.nodeByIdentity.has(ownIdentity)
    ) {
      this.nodeByIdentity.set(ownIdentity, node);
    }
    return ref;
  }

  private getDelta(input: {
    readonly base: number;
    readonly keys: readonly string[];
    readonly refs: readonly number[];
    readonly signature: string;
  }): number[] {
    const fields = this.fieldsByNode.get(input.base) as ObjectFields;
    fields.byKey ??= new Map(
      fields.keys.map((key, index) => [key, fields.refs[index] as number]),
    );
    const baseRefs = fields.byKey;

    const delta = [
      WIRE_NODE_DELTA,
      input.base,
      this.getShapeId(input.signature, input.keys),
    ];
    input.keys.forEach((key, position) => {
      const ref = input.refs[position] as number;
      if (baseRefs.get(key) !== ref) {
        delta.push(position, ref);
      }
    });
    return delta;
  }

  private getShapeId(signature: string, keys: readonly string[]): number {
    let id = this.shapeIds.get(signature);
    if (id === undefined) {
      id = this.shapes.length;
      this.shapes.push([...keys]);
      this.shapeIds.set(signature, id);
    }
    return id;
  }

  private getPrimitiveRef(value: WirePrimitive): number {
    const ids:
      Map<string, number> | Map<number, number> | Map<boolean | null, number> =
      typeof value === "string"
        ? this.stringIds
        : typeof value === "number"
          ? this.numberIds
          : this.literalIds;
    const typed = ids as Map<WirePrimitive, number>;
    let id = typed.get(value);
    if (id === undefined) {
      id = this.primitives.length;
      // `-0` and `0` share one entry; JSON writes both as `0`.
      this.primitives.push(
        typeof value === "number" && value === 0 ? 0 : value,
      );
      typed.set(value, id);
    }
    return id;
  }

  /** The node ref already written for `content`, if any. */
  private lookup(content: readonly number[]): number | undefined {
    const bucket = this.interned.get(hashContent(content));
    const match = bucket?.find((entry) =>
      isSameContent(entry.content, content),
    );
    return match === undefined ? undefined : -match.node - 1;
  }

  /** Writes `content` as a node unless it exists; `alias` is the full form a delta node also answers for. */
  private intern(content: number[], alias: readonly number[] | null): number {
    const existing = this.lookup(content);
    if (existing !== undefined) {
      return existing;
    }
    const node = this.nodes.length;
    this.nodes.push(content);
    for (const form of alias === null ? [content] : [content, alias]) {
      const hash = hashContent(form);
      const bucket = this.interned.get(hash);
      if (bucket === undefined) {
        this.interned.set(hash, [{ content: form, node }]);
      } else {
        bucket.push({ content: form, node });
      }
    }
    return -node - 1;
  }

  /** Orders the primitives by how many refs name them, most first, so the common ones get the shortest refs. */
  private rankPrimitives(root: number): { order: number[]; remap: number[] } {
    const counts = new Array<number>(this.primitives.length).fill(0);
    const count = (ref: number): void => {
      if (ref >= 0) {
        counts[ref] = (counts[ref] as number) + 1;
      }
    };
    count(root);
    for (const node of this.nodes) {
      const kind = node[0];
      if (kind === WIRE_NODE_DELTA) {
        for (let index = 4; index < node.length; index += 2) {
          count(node[index] as number);
        }
      } else {
        for (
          let index = kind === WIRE_NODE_SHAPED ? 2 : 1;
          index < node.length;
          index += 1
        ) {
          count(node[index] as number);
        }
      }
    }

    const order = counts
      .map((_, id) => id)
      .sort(
        (left, right) =>
          (counts[right] as number) - (counts[left] as number) || left - right,
      );
    const remap = new Array<number>(order.length);
    order.forEach((id, rank) => {
      remap[id] = rank;
    });
    return { order, remap };
  }
}

/** FNV-1a over the node's integers. */
function hashContent(content: readonly number[]): number {
  let hash = 0x811c9dc5;
  for (const entry of content) {
    hash = Math.imul(hash ^ (entry | 0), 0x01000193);
  }
  return hash;
}

function isSameContent(
  left: readonly number[],
  right: readonly number[],
): boolean {
  return (
    left.length === right.length &&
    left.every((entry, index) => entry === right[index])
  );
}
