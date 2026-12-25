// The canonical form of plain data, shared by `memoizeByContent` and `contentHash`: every leaf carries its type (so
// `1`, `"1"`, `true`, `null` and `undefined` never meet, nor do `NaN` and `null`), object keys are sorted, a `Date`
// counts by its time and `-0` stays apart from `0`. A property set to `undefined` differs from a missing one: at worst
// a miss, never a wrong hit.

/**
 * The canonical string of `value`. Anything it cannot read in full (a function, a symbol, a `Map`, a class instance,
 * a cycle) throws a `TypeError` whose message starts with `subject` (for example `contentHash: the value`): a key that
 * ignores part of its input would answer for content it never saw.
 */
export function toContentKey(value: unknown, subject: string): string {
  return toKey(value, subject, new Set());
}

function toKey(value: unknown, subject: string, path: Set<object>): string {
  switch (typeof value) {
    case "undefined":
      return "u";
    case "boolean":
      return value ? "t" : "f";
    case "number":
      return `n${Object.is(value, -0) ? "-0" : String(value)}`;
    case "bigint":
      return `b${String(value)}`;
    case "string":
      return JSON.stringify(value);
    case "object":
      return value === null ? "null" : toObjectKey(value, subject, path);
    default:
      throw new TypeError(`${subject} holds a ${typeof value}, which has no content key`);
  }
}

function toObjectKey(value: object, subject: string, path: Set<object>): string {
  if (value instanceof Date) return `d${String(value.getTime())}`;
  if (path.has(value)) throw new TypeError(`${subject} holds a cycle`);
  path.add(value);
  let key: string;
  if (Array.isArray(value)) {
    key = `[${value.map((item: unknown) => toKey(item, subject, path)).join(",")}]`;
  } else {
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError(`${subject} holds a ${value.constructor.name}, which has no content key`);
    }
    const entries = Object.keys(value)
      .sort()
      .map((name) => `${JSON.stringify(name)}:${toKey((value as Record<string, unknown>)[name], subject, path)}`);
    key = `{${entries.join(",")}}`;
  }
  path.delete(value);
  return key;
}
