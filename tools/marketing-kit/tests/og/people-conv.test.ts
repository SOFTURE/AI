import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { loadPeopleNetwork, runPeopleNetwork, type FeatureMap, type PeopleNetwork } from "../../src/og/people.js";

type ConvOperation = Extract<PeopleNetwork["ops"][number], { op: "conv" }>;

interface ConvCase {
  name: string;
  cin: number;
  cout: number;
  height: number;
  width: number;
  k: number;
  stride: number;
  pad: number;
  group: number;
  act?: "silu";
}

/** Repeatable values in -1 to 1, so a failure shows the same numbers on every run. */
function makeValues(length: number, seed: number): Float32Array {
  let state = seed;
  return Float32Array.from({ length }, () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return (state / 0x7fffffff) * 2 - 1;
  });
}

/**
 * The convolution as the detector first computed it: one tap at a time over the whole map, each sum rounded to
 * float32 when stored. The oracle of the faster loops, which must give these bits.
 */
function runReferenceConv(input: FeatureMap, op: ConvOperation, weights: Float32Array): FeatureMap {
  const { cout, k, stride, pad, group } = op;
  const height = Math.floor((input.height + 2 * pad - k) / stride) + 1;
  const width = Math.floor((input.width + 2 * pad - k) / stride) + 1;
  const plane = height * width;
  const inPlane = input.height * input.width;
  const perGroupIn = input.channels / group;
  const perGroupOut = cout / group;
  const biasAt = op.w + cout * perGroupIn * k * k;
  const out = new Float32Array(cout * plane);
  for (let o = 0; o < cout; o++) {
    const target = o * plane;
    out.fill(weights[biasAt + o] as number, target, target + plane);
    const firstIn = Math.floor(o / perGroupOut) * perGroupIn;
    for (let ci = 0; ci < perGroupIn; ci++) {
      const source = (firstIn + ci) * inPlane;
      for (let ky = 0; ky < k; ky++) {
        for (let kx = 0; kx < k; kx++) {
          const weight = weights[op.w + (o * perGroupIn + ci) * k * k + ky * k + kx] as number;
          for (let y = 0; y < height; y++) {
            const iy = y * stride + ky - pad;
            if (iy < 0 || iy >= input.height) continue;
            for (let x = 0; x < width; x++) {
              const ix = x * stride + kx - pad;
              if (ix < 0 || ix >= input.width) continue;
              const at = target + y * width + x;
              out[at] = (out[at] as number) + weight * (input.data[source + iy * input.width + ix] as number);
            }
          }
        }
      }
    }
  }
  if (op.act === "silu") {
    for (let i = 0; i < out.length; i++) {
      const value = out[i] as number;
      out[i] = value / (1 + Math.exp(-value));
    }
  }
  return { data: out, channels: cout, height, width };
}

/** The bits of a map's values, so that equal means the same float32, signed zeros and all. */
const bitsOf = (map: FeatureMap): number[] => Array.from(new Uint32Array(map.data.buffer, map.data.byteOffset, map.data.length));

const CASES: ConvCase[] = [
  ...[1, 2, 3, 4, 5, 7, 8, 9, 13].map((cin): ConvCase => ({ name: `1×1 over ${String(cin)} channels`, cin, cout: 3, height: 5, width: 7, k: 1, stride: 1, pad: 0, group: 1, act: "silu" })),
  { name: "1×1 on one cell", cin: 6, cout: 2, height: 1, width: 1, k: 1, stride: 1, pad: 0, group: 1 },
  { name: "1×1 in two groups", cin: 10, cout: 4, height: 4, width: 3, k: 1, stride: 1, pad: 0, group: 2 },
  { name: "1×1 at stride 2", cin: 3, cout: 2, height: 7, width: 6, k: 1, stride: 2, pad: 0, group: 1 },
  ...[
    [1, 1],
    [1, 4],
    [4, 1],
    [2, 2],
    [3, 3],
    [7, 5],
    [8, 9],
  ].flatMap(([height, width]): ConvCase[] => [
    { name: `depthwise 3×3 on ${String(height)}×${String(width)}`, cin: 4, cout: 4, height: height as number, width: width as number, k: 3, stride: 1, pad: 1, group: 4, act: "silu" },
    { name: `depthwise 3×3 at stride 2 on ${String(height)}×${String(width)}`, cin: 4, cout: 4, height: height as number, width: width as number, k: 3, stride: 2, pad: 1, group: 4 },
    { name: `full 3×3 on ${String(height)}×${String(width)}`, cin: 3, cout: 5, height: height as number, width: width as number, k: 3, stride: 1, pad: 1, group: 1, act: "silu" },
    { name: `full 3×3 at stride 2 on ${String(height)}×${String(width)}`, cin: 5, cout: 2, height: height as number, width: width as number, k: 3, stride: 2, pad: 1, group: 1 },
  ]),
  { name: "3×3 at stride 3", cin: 2, cout: 2, height: 10, width: 11, k: 3, stride: 3, pad: 1, group: 1 },
  { name: "3×3 without padding", cin: 2, cout: 3, height: 6, width: 5, k: 3, stride: 1, pad: 0, group: 1 },
  { name: "3×3 with two cells of padding", cin: 2, cout: 2, height: 4, width: 5, k: 3, stride: 1, pad: 2, group: 1 },
  { name: "5×5", cin: 2, cout: 2, height: 6, width: 7, k: 5, stride: 1, pad: 2, group: 1, act: "silu" },
  { name: "2×2 at stride 2", cin: 3, cout: 3, height: 6, width: 8, k: 2, stride: 2, pad: 0, group: 3 },
];

describe("the people detector's convolution", () => {
  it.each(CASES)("gives the same float32 values as the tap-by-tap walk: $name", (convCase) => {
    const { cin, cout, height, width, k, stride, pad, group, act } = convCase;
    // Values before the operation's own, so a wrong weight offset reads something else.
    const offset = 11;
    const weightCount = cout * (cin / group) * k * k + cout;
    const weights = makeValues(offset + weightCount, 5);
    const op: ConvOperation = { op: "conv", in: 0, out: 1, cin, cout, k, stride, pad, group, w: offset, ...(act === undefined ? {} : { act }) };
    const input: FeatureMap = { data: makeValues(cin * height * width, 3), channels: cin, height, width };
    const network: PeopleNetwork = { input: height, strides: [1], outputs: [1], ops: [op], weights };

    const [answer] = runPeopleNetwork(network, input) as [FeatureMap];
    const expected = runReferenceConv(input, op, weights);

    expect([answer.channels, answer.height, answer.width]).toEqual([expected.channels, expected.height, expected.width]);
    expect(bitsOf(answer)).toEqual(bitsOf(expected));
  });

  it("keeps the whole network's outputs on the reference input, bit for bit", () => {
    const side = 416;
    const data = new Float32Array(3 * side * side);
    for (let c = 0; c < 3; c++) for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) data[(c * side + y) * side + x] = (x * 7 + y * 13 + c * 29) % 256;
    const outputs = runPeopleNetwork(loadPeopleNetwork(), { data, channels: 3, height: side, width: side });

    // Recorded from 0.84.2, before the loops changed.
    expect(outputs.map((map) => createHash("sha256").update(new Uint8Array(map.data.buffer, map.data.byteOffset, map.data.byteLength)).digest("hex"))).toEqual([
      "57cff6d9bc874d7ce78430397e5feb9da58267438cfe1fb39ad80890cb0cb45f",
      "3f315b871970b6998477d7c1415ea7bb2dcd5a64e89a52128b307c1edd046419",
      "de4a1241f198d48b21e01f68c75e2374ec7979235e48934a55e0825efd8812a0",
    ]);
  });
});
