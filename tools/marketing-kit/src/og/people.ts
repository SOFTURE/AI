import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { Resvg } from "@resvg/resvg-js";
import { z } from "zod";

import { readHalfFloats } from "../footage/speaker-embedding.js";
import { getOrientationMatrix, getOrientedSize, readPhotoInfo } from "./photo.js";
import { err, ok, type OgResult } from "./result.js";

/**
 * The people on a photo, found as boxes, so a cover's text can keep off them. The detector is YOLOX-Nano (Apache 2.0,
 * see `models/LICENSE-yolox.txt` and NOTICE), trained on COCO, of whose 80 classes only `person` is read: a person's
 * box holds the whole figure the photo shows, the face included. Its network is run in plain TypeScript from the
 * operations in `models/yolox-nano-416.json` and the weights in `models/yolox-nano-416.f16`
 * (`scripts/yolox-weights.py`), so it needs no native module, no runtime and no network: the photo (its EXIF
 * orientation applied) is scaled to fit 416×416 at the top left on grey, as YOLOX's own demo does, the network gives a
 * box and a score per cell of three grids (strides 8, 16 and 32), and the boxes over `minScore` are kept after
 * non-maximum suppression. Synchronous and CPU-bound (about a second): run it off the main thread.
 */
export const PEOPLE_RULES = {
  /** The square side the network reads, px. */
  inputSize: 416,
  /** The grey the photo is padded with to a square, as YOLOX's demo pads. */
  padValue: 114,
  /** A box counts as a person at or above this score (objectness times the person class). */
  minScore: 0.35,
  /** A box overlapping a better one by this intersection over union or more is the same person. */
  nmsIou: 0.45,
  /** At most this many people are answered, the best first. */
  maxPeople: 30,
} as const;

/** The detector's name as answered with each finding. */
export const PEOPLE_MODEL = "yolox-nano-416";

/** One person on the photo: the box as fractions (0 to 1) of the upright photo's width and height, and its score. */
export interface PhotoPerson {
  left: number;
  top: number;
  right: number;
  bottom: number;
  score: number;
}

/** What the detector found on one photo. */
export interface PhotoPeople {
  /** `PEOPLE_MODEL`. */
  model: string;
  /** The people, the best score first; empty when nobody was found. */
  people: PhotoPerson[];
}

const operationSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("focus"),
    in: z.number().int(),
    out: z.number().int(),
  }),
  z.object({
    op: z.literal("conv"),
    in: z.number().int(),
    out: z.number().int(),
    cout: z.number().int().positive(),
    cin: z.number().int().positive(),
    k: z.number().int().positive(),
    stride: z.number().int().positive(),
    pad: z.number().int().min(0),
    group: z.number().int().positive(),
    w: z.number().int().min(0),
    act: z.literal("silu").optional(),
  }),
  z.object({
    op: z.literal("sigmoid"),
    in: z.number().int(),
    out: z.number().int(),
  }),
  z.object({
    op: z.literal("add"),
    in: z.array(z.number().int()).length(2),
    out: z.number().int(),
  }),
  z.object({
    op: z.literal("concat"),
    in: z.array(z.number().int()).min(1),
    out: z.number().int(),
  }),
  z.object({
    op: z.literal("maxpool"),
    in: z.number().int(),
    out: z.number().int(),
    k: z.number().int().positive(),
  }),
  z.object({
    op: z.literal("upsample2"),
    in: z.number().int(),
    out: z.number().int(),
  }),
]);

const networkSchema = z.object({
  input: z.number().int().positive(),
  strides: z.array(z.number().int().positive()),
  outputs: z.array(z.number().int()),
  values: z.number().int().positive(),
  ops: z.array(operationSchema),
});

type Operation = z.infer<typeof operationSchema>;

/** The network: its operations in order and its weights. */
export interface PeopleNetwork {
  input: number;
  strides: number[];
  outputs: number[];
  ops: Operation[];
  weights: Float32Array;
}

/** A feature map: `channels` planes of `height` × `width`, plane after plane. */
export interface FeatureMap {
  data: Float32Array;
  channels: number;
  height: number;
  width: number;
}

const MODELS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../models");

/** The network's operations shipped with the kit. */
export const PEOPLE_NETWORK_FILE = join(MODELS_DIR, "yolox-nano-416.json");

/** The network's weights shipped with the kit. */
export const PEOPLE_WEIGHTS_FILE = join(MODELS_DIR, "yolox-nano-416.f16");

/** The network from its operations (JSON text) and weights; throws when they do not go together, a broken package. */
export function readPeopleNetwork(json: string, weights: Float32Array): PeopleNetwork {
  const network = networkSchema.parse(JSON.parse(json));
  if (network.values !== weights.length)
    throw new Error(`the people detector's weights hold ${String(weights.length)} values, its operations ${String(network.values)}`);
  if (network.outputs.length !== network.strides.length) throw new Error("the people detector names an output per stride");
  return {
    input: network.input,
    strides: network.strides,
    outputs: network.outputs,
    ops: network.ops,
    weights,
  };
}

const loaded = new Map<string, PeopleNetwork>();

/**
 * The network in `modelsDir` (`yolox-nano-416.json` and `yolox-nano-416.f16`), the kit's own `models/` by default,
 * read once per folder. Throws when the files are missing or do not go together: a broken package or image.
 */
export function loadPeopleNetwork(modelsDir: string = MODELS_DIR): PeopleNetwork {
  const cached = loaded.get(modelsDir);
  if (cached !== undefined) return cached;
  const network = readPeopleNetwork(
    readFileSync(join(modelsDir, "yolox-nano-416.json"), "utf8"),
    readHalfFloats(readFileSync(join(modelsDir, "yolox-nano-416.f16"))),
  );
  loaded.set(modelsDir, network);
  return network;
}

const getMap = (maps: Map<number, FeatureMap>, id: number): FeatureMap => {
  const map = maps.get(id);
  if (map === undefined) throw new Error(`the people detector reads tensor ${String(id)} before it is written`);
  return map;
};

/** YOLOX's Focus: every second pixel, four ways, stacked as channels (top left, bottom left, top right, bottom right). */
function runFocus(input: FeatureMap): FeatureMap {
  const height = input.height >> 1;
  const width = input.width >> 1;
  const plane = height * width;
  const data = new Float32Array(input.channels * 4 * plane);
  const offsets: readonly (readonly [number, number])[] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];
  offsets.forEach(([dy, dx], part) => {
    for (let c = 0; c < input.channels; c++) {
      const from = c * input.height * input.width;
      const to = (part * input.channels + c) * plane;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) data[to + y * width + x] = input.data[from + (2 * y + dy) * input.width + 2 * x + dx] as number;
      }
    }
  });
  return { data, channels: input.channels * 4, height, width };
}

/** A convolution with the folded batch norm's bias, optionally followed by SiLU. */
function runConv(input: FeatureMap, op: Extract<Operation, { op: "conv" }>, weights: Float32Array): FeatureMap {
  const { cout, k, stride, pad, group } = op;
  const height = Math.floor((input.height + 2 * pad - k) / stride) + 1;
  const width = Math.floor((input.width + 2 * pad - k) / stride) + 1;
  const plane = height * width;
  const inPlane = input.height * input.width;
  const perGroupIn = input.channels / group;
  const perGroupOut = cout / group;
  const weightSize = perGroupIn * k * k;
  const biasAt = op.w + cout * weightSize;
  const out = new Float32Array(cout * plane);
  for (let o = 0; o < cout; o++) {
    const bias = weights[biasAt + o] as number;
    const target = o * plane;
    out.fill(bias, target, target + plane);
    const firstIn = Math.floor(o / perGroupOut) * perGroupIn;
    for (let ci = 0; ci < perGroupIn; ci++) {
      const source = (firstIn + ci) * inPlane;
      for (let ky = 0; ky < k; ky++) {
        for (let kx = 0; kx < k; kx++) {
          const weight = weights[op.w + (o * perGroupIn + ci) * k * k + ky * k + kx] as number;
          if (k === 1 && stride === 1 && pad === 0) {
            for (let p = 0; p < plane; p++) out[target + p] = (out[target + p] as number) + weight * (input.data[source + p] as number);
            continue;
          }
          for (let y = 0; y < height; y++) {
            const iy = y * stride + ky - pad;
            if (iy < 0 || iy >= input.height) continue;
            const row = source + iy * input.width;
            const outRow = target + y * width;
            for (let x = 0; x < width; x++) {
              const ix = x * stride + kx - pad;
              if (ix < 0 || ix >= input.width) continue;
              out[outRow + x] = (out[outRow + x] as number) + weight * (input.data[row + ix] as number);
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

/** The largest value in a `size` × `size` window around each pixel (stride 1, the map's size kept): rows, then columns. */
function runMaxPool(input: FeatureMap, size: number): FeatureMap {
  const { channels, height, width } = input;
  const half = size >> 1;
  const rows = new Float32Array(input.data.length);
  const out = new Float32Array(input.data.length);
  for (let c = 0; c < channels; c++) {
    const base = c * height * width;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let best = -Infinity;
        for (let dx = Math.max(0, x - half); dx <= Math.min(width - 1, x + half); dx++) best = Math.max(best, input.data[base + y * width + dx] as number);
        rows[base + y * width + x] = best;
      }
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let best = -Infinity;
        for (let dy = Math.max(0, y - half); dy <= Math.min(height - 1, y + half); dy++) best = Math.max(best, rows[base + dy * width + x] as number);
        out[base + y * width + x] = best;
      }
    }
  }
  return { data: out, channels, height, width };
}

/** Each pixel repeated into a 2 × 2 block (nearest). */
function runUpsample(input: FeatureMap): FeatureMap {
  const height = input.height * 2;
  const width = input.width * 2;
  const data = new Float32Array(input.channels * height * width);
  for (let c = 0; c < input.channels; c++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) data[(c * height + y) * width + x] = input.data[(c * input.height + (y >> 1)) * input.width + (x >> 1)] as number;
    }
  }
  return { data, channels: input.channels, height, width };
}

function runConcat(inputs: FeatureMap[]): FeatureMap {
  const [first] = inputs;
  if (first === undefined) throw new Error("the people detector concatenates nothing");
  const data = new Float32Array(inputs.reduce((sum, map) => sum + map.data.length, 0));
  let at = 0;
  for (const map of inputs) {
    if (map.height !== first.height || map.width !== first.width) throw new Error("the people detector concatenates maps of different sizes");
    data.set(map.data, at);
    at += map.data.length;
  }
  return {
    data,
    channels: inputs.reduce((sum, map) => sum + map.channels, 0),
    height: first.height,
    width: first.width,
  };
}

function runAdd(a: FeatureMap, b: FeatureMap): FeatureMap {
  if (a.data.length !== b.data.length) throw new Error("the people detector adds maps of different sizes");
  const data = new Float32Array(a.data.length);
  for (let i = 0; i < data.length; i++) data[i] = (a.data[i] as number) + (b.data[i] as number);
  return { data, channels: a.channels, height: a.height, width: a.width };
}

function runSigmoid(input: FeatureMap): FeatureMap {
  const data = new Float32Array(input.data.length);
  for (let i = 0; i < data.length; i++) data[i] = 1 / (1 + Math.exp(-(input.data[i] as number)));
  return {
    data,
    channels: input.channels,
    height: input.height,
    width: input.width,
  };
}

/** The tensors an operation reads. */
const readsOf = (op: Operation): number[] => (Array.isArray(op.in) ? op.in : [op.in]);

/**
 * Runs the network on a 3 × `input` × `input` map (BGR, 0 to 255) and answers its outputs, one map per stride: the
 * box (4 channels), the objectness and the 80 classes (sigmoids) per cell.
 */
export function runPeopleNetwork(network: PeopleNetwork, image: FeatureMap): FeatureMap[] {
  const lastRead = new Map<number, number>();
  network.ops.forEach((op, index) => {
    for (const id of readsOf(op)) lastRead.set(id, index);
  });
  for (const id of network.outputs) lastRead.set(id, Infinity);
  const maps = new Map<number, FeatureMap>([[0, image]]);
  network.ops.forEach((op, index) => {
    let out: FeatureMap;
    if (op.op === "focus") out = runFocus(getMap(maps, op.in));
    else if (op.op === "conv") out = runConv(getMap(maps, op.in), op, network.weights);
    else if (op.op === "sigmoid") out = runSigmoid(getMap(maps, op.in));
    else if (op.op === "add") out = runAdd(getMap(maps, op.in[0] as number), getMap(maps, op.in[1] as number));
    else if (op.op === "concat") out = runConcat(op.in.map((id) => getMap(maps, id)));
    else if (op.op === "maxpool") out = runMaxPool(getMap(maps, op.in), op.k);
    else out = runUpsample(getMap(maps, op.in));
    maps.set(op.out, out);
    // A tensor no later operation reads is dropped, so the run holds only the live maps.
    for (const id of readsOf(op)) if (lastRead.get(id) === index) maps.delete(id);
  });
  return network.outputs.map((id) => getMap(maps, id));
}

/** A box on the network's square input, px, with its score. */
interface InputBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  score: number;
}

/** The person boxes of the network's outputs over `minScore`, on its input square. */
export function decodePeople(outputs: FeatureMap[], strides: readonly number[], minScore: number = PEOPLE_RULES.minScore): InputBox[] {
  const boxes: InputBox[] = [];
  outputs.forEach((map, level) => {
    const stride = strides[level] as number;
    const plane = map.height * map.width;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const cell = y * map.width + x;
        const score = (map.data[4 * plane + cell] as number) * (map.data[5 * plane + cell] as number);
        if (score < minScore) continue;
        const cx = ((map.data[cell] as number) + x) * stride;
        const cy = ((map.data[plane + cell] as number) + y) * stride;
        const w = Math.exp(map.data[2 * plane + cell] as number) * stride;
        const h = Math.exp(map.data[3 * plane + cell] as number) * stride;
        boxes.push({
          left: cx - w / 2,
          top: cy - h / 2,
          right: cx + w / 2,
          bottom: cy + h / 2,
          score,
        });
      }
    }
  });
  return boxes;
}

/** The intersection over union of two boxes; 0 when either is empty. */
export function getIntersectionOverUnion(a: Omit<InputBox, "score">, b: Omit<InputBox, "score">): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (width <= 0 || height <= 0) return 0;
  const shared = width * height;
  const union = (a.right - a.left) * (a.bottom - a.top) + (b.right - b.left) * (b.bottom - b.top) - shared;
  return union <= 0 ? 0 : shared / union;
}

/** Greedy non-maximum suppression: the best box first, every box that overlaps a kept one by `iou` or more dropped. */
export function suppressOverlaps<T extends InputBox>(boxes: T[], iou: number = PEOPLE_RULES.nmsIou): T[] {
  const kept: T[] = [];
  for (const box of [...boxes].sort((a, b) => b.score - a.score)) {
    if (kept.every((other) => getIntersectionOverUnion(box, other) < iou)) kept.push(box);
  }
  return kept;
}

const clampUnit = (value: number) => Math.min(1, Math.max(0, value));
const round4 = (value: number) => Math.round(value * 10_000) / 10_000;

/**
 * The photo scaled to fit the network's square at the top left (EXIF orientation applied) on `padValue` grey, as a
 * 3 × side × side map in BGR, 0 to 255, and the scale it was drawn at; an error when the photo cannot be read.
 */
function readPhotoInput(
  photo: Buffer,
  side: number,
): OgResult<{
  image: FeatureMap;
  scale: number;
  width: number;
  height: number;
}> {
  const info = readPhotoInfo(photo);
  if (!info.ok) return err(info.error);
  const oriented = getOrientedSize(info.value);
  const scale = side / Math.max(oriented.width, oriented.height);
  const matrix = getOrientationMatrix(info.value.orientation, info.value.width, info.value.height).join(" ");
  const grey = PEOPLE_RULES.padValue;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(side)}" height="${String(side)}" viewBox="0 0 ${String(side)} ${String(side)}">` +
    `<rect width="${String(side)}" height="${String(side)}" fill="rgb(${String(grey)},${String(grey)},${String(grey)})"/>` +
    `<image href="data:image/${info.value.format};base64,${photo.toString("base64")}" width="${String(info.value.width)}" height="${String(info.value.height)}" preserveAspectRatio="none" transform="scale(${String(scale)}) matrix(${matrix})"/></svg>`;
  let pixels: Buffer;
  try {
    pixels = new Resvg(svg, {
      fitTo: { mode: "original" },
      font: { loadSystemFonts: false },
    }).render().pixels;
  } catch (error) {
    return err(`drawing the photo for the people detector failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const plane = side * side;
  const data = new Float32Array(3 * plane);
  for (let p = 0; p < plane; p++) {
    data[p] = pixels[p * 4 + 2] ?? 0;
    data[plane + p] = pixels[p * 4 + 1] ?? 0;
    data[2 * plane + p] = pixels[p * 4] ?? 0;
  }
  return ok({
    image: { data, channels: 3, height: side, width: side },
    scale,
    width: oriented.width,
    height: oriented.height,
  });
}

/**
 * The people on a JPEG or PNG photo, as boxes in fractions of the upright photo, the best first; an error when the
 * photo cannot be read. `network` is the kit's own by default (tests pass another).
 */
export function findPhotoPeople(photo: Buffer, network: PeopleNetwork = loadPeopleNetwork()): OgResult<PhotoPeople> {
  const input = readPhotoInput(photo, network.input);
  if (!input.ok) return err(input.error);
  const { scale, width, height } = input.value;
  const outputs = runPeopleNetwork(network, input.value.image);
  const kept = suppressOverlaps(decodePeople(outputs, network.strides)).slice(0, PEOPLE_RULES.maxPeople);
  const people = kept
    .map((box) => ({
      left: round4(clampUnit(box.left / scale / width)),
      top: round4(clampUnit(box.top / scale / height)),
      right: round4(clampUnit(box.right / scale / width)),
      bottom: round4(clampUnit(box.bottom / scale / height)),
      score: Math.round(box.score * 1000) / 1000,
    }))
    .filter((box) => box.right > box.left && box.bottom > box.top);
  return ok({ model: PEOPLE_MODEL, people });
}
