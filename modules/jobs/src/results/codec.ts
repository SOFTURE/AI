// The stored form of a derived result: `v8.serialize`, the structured clone a worker boundary already applies (a `Map`,
// a `Date`, `NaN`, `-0` and `undefined` come back as they went in), then raw deflate.
import { promisify } from "node:util";
import { deserialize, serialize } from "node:v8";
import { deflateRaw, inflateRaw } from "node:zlib";
import { err, ok, type Result } from "@softure-ai/core";

const deflate = promisify(deflateRaw);
const inflate = promisify(inflateRaw);

/** The bytes a value is stored as. Throws (a `DataCloneError`) on a value the structured clone cannot copy, such as a function. */
export async function encodeDerivedResult(value: unknown): Promise<Uint8Array> {
  return deflate(serialize(value));
}

/** The value stored as `bytes`, or `derived_results.undecodable` when they are not a value this process can read. */
export async function decodeDerivedResult(bytes: Uint8Array): Promise<Result<unknown, "derived_results.undecodable">> {
  try {
    return ok(deserialize(await inflate(bytes)));
  } catch {
    return err("derived_results.undecodable");
  }
}
