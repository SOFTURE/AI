// Test helpers for deliverability: fixture reports, a ZIP writer (stored or deflated, with or without a data
// descriptor) and resolvers that answer from a table.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";

export function readFixture(name: string): Uint8Array {
  return readFileSync(join(import.meta.dirname, "fixtures/dmarc", name));
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  readonly name: string;
  readonly content: Uint8Array;
}

/** A ZIP archive; `deflate` compresses each entry, `dataDescriptor` defers sizes as streaming writers (Google) do. */
export function writeZip(entries: readonly ZipEntry[], options: { readonly deflate?: boolean; readonly dataDescriptor?: boolean } = {}): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = options.deflate === true ? deflateRawSync(entry.content) : Buffer.from(entry.content);
    const crc = crc32(entry.content);
    const flags = options.dataDescriptor === true ? 0x08 : 0;
    const method = options.deflate === true ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(options.dataDescriptor === true ? 0 : crc, 14);
    local.writeUInt32LE(options.dataDescriptor === true ? 0 : data.length, 18);
    local.writeUInt32LE(options.dataDescriptor === true ? 0 : entry.content.length, 22);
    local.writeUInt16LE(name.length, 26);
    const descriptor = Buffer.alloc(options.dataDescriptor === true ? 16 : 0);
    if (options.dataDescriptor === true) {
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc, 4);
      descriptor.writeUInt32LE(data.length, 8);
      descriptor.writeUInt32LE(entry.content.length, 12);
    }
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(entry.content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data, descriptor);
    centrals.push(central, name);
    offset += local.length + name.length + data.length + descriptor.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

/** A DNS error with a Node error code (`ENOTFOUND`, `ESERVFAIL`, ...). */
export function dnsError(code: string): Error {
  return Object.assign(new Error(code), { code });
}

/** A resolver that answers from `table`: an array for records, a string for an error code; anything else NXDOMAIN. */
export function tableResolver<T>(table: Readonly<Record<string, readonly T[] | string>>): (host: string) => Promise<T[]> {
  return (host) => {
    const answer = table[host];
    if (answer === undefined) return Promise.reject(dnsError("ENOTFOUND"));
    if (typeof answer === "string") return Promise.reject(dnsError(answer));
    return Promise.resolve([...answer]);
  };
}
