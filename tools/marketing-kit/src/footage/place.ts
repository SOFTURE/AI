import { z } from "zod";

import type { FootagePosition } from "./recording.js";

/**
 * A place name for a clip's position: a reverse geocoder (OpenStreetMap Nominatim by default) behind a lookup that
 * caches by rounded position and sends at most one request per interval, as Nominatim's usage policy asks
 * (https://operations.osmfoundation.org/policies/nominatim/: one request a second, an identifying user agent, cached
 * results). Fifty clips shot at one spot make one request.
 */

export interface PlaceName {
  /** The name to show: "Bangkok, Suvarnabhumi Airport", the locality and the named place. */
  label: string;
  /** The named place (a venue, a landmark, a street), when the geocoder gives one. */
  name: string | null;
  /** The city, town or village. */
  locality: string | null;
  /** The province, state or region. */
  region: string | null;
  country: string | null;
  /** ISO 3166-1 alpha-2, lower case. */
  countryCode: string | null;
}

export type ReverseGeocodeResult = { ok: true; place: PlaceName | null } | { ok: false; error: string };

/** Asks one geocoder for one position; `place: null` when it knows no place there. Resolves, never rejects (except on abort). */
export type ReverseGeocode = (position: Pick<FootagePosition, "latitude" | "longitude">, options: { signal?: AbortSignal }) => Promise<ReverseGeocodeResult>;

export type PlaceLookupResult =
  | { ok: true; place: PlaceName | null; key: string; source: "cache" | "geocoder" }
  | { ok: false; error: string; key: string };

export type LookupPlace = (position: Pick<FootagePosition, "latitude" | "longitude">, options?: { signal?: AbortSignal }) => Promise<PlaceLookupResult>;

/** Where looked-up places are kept: `undefined` is not looked up yet, `null` a known miss. */
export interface PlaceCache {
  get(key: string): Promise<PlaceName | null | undefined>;
  set(key: string, place: PlaceName | null): Promise<void>;
}

/** Four decimals is about 11 m, three about 110 m: one spot, one request. */
export const DEFAULT_PLACE_KEY_DECIMALS = 3;

/** Nominatim's limit: one request a second. */
export const DEFAULT_PLACE_LOOKUP_INTERVAL_MS = 1000;

export const MAX_MEMORY_PLACE_CACHE_KEYS = 1000;

/** The cache key of a position: latitude and longitude rounded to `decimals` (`13.690,100.750`). */
export function getPlaceKey(position: Pick<FootagePosition, "latitude" | "longitude">, decimals: number = DEFAULT_PLACE_KEY_DECIMALS): string {
  // `+ 0` turns -0 into 0, so a spot on the equator has one key.
  const round = (value: number) => (Number(value.toFixed(decimals)) + 0).toFixed(decimals);
  return `${round(position.latitude)},${round(position.longitude)}`;
}

/** A process-wide cache that forgets the oldest key past `maxKeys`. */
export function createMemoryPlaceCache(maxKeys: number = MAX_MEMORY_PLACE_CACHE_KEYS): PlaceCache {
  const entries = new Map<string, PlaceName | null>();
  return {
    get: (key) => Promise.resolve(entries.get(key)),
    set: (key, place) => {
      entries.delete(key);
      entries.set(key, place);
      for (const key of entries.keys()) {
        if (entries.size <= maxKeys) break;
        entries.delete(key);
      }
      return Promise.resolve();
    },
  };
}

export interface PlaceLookupOptions {
  reverseGeocode: ReverseGeocode;
  cache?: PlaceCache;
  /** The least time between two requests to the geocoder. */
  minIntervalMs?: number;
  decimals?: number;
  /** Milliseconds now; tests pass a fake clock. */
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

function sleepFor(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(signal.reason as Error);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(signal?.reason as Error);
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * A place lookup: a cached answer without a request; lookups of one key in flight share one request; requests are
 * sent one at a time, at least `minIntervalMs` apart. A found place and a known miss are cached; a failure is not, so
 * the next lookup asks again.
 */
export function createPlaceLookup(options: PlaceLookupOptions): LookupPlace {
  const cache = options.cache ?? createMemoryPlaceCache();
  const minIntervalMs = options.minIntervalMs ?? DEFAULT_PLACE_LOOKUP_INTERVAL_MS;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? sleepFor;
  const inFlight = new Map<string, Promise<PlaceLookupResult>>();
  let queue: Promise<unknown> = Promise.resolve();
  let lastRequestAt: number | null = null;

  async function request(position: Pick<FootagePosition, "latitude" | "longitude">, key: string, signal?: AbortSignal): Promise<PlaceLookupResult> {
    const wait = lastRequestAt === null ? 0 : lastRequestAt + minIntervalMs - now();
    if (wait > 0) await sleep(wait, signal);
    lastRequestAt = now();
    const answer = await options.reverseGeocode({ latitude: position.latitude, longitude: position.longitude }, signal === undefined ? {} : { signal });
    if (!answer.ok) return { ok: false, error: answer.error, key };
    await cache.set(key, answer.place);
    return { ok: true, place: answer.place, key, source: "geocoder" };
  }

  async function lookUp(position: Pick<FootagePosition, "latitude" | "longitude">, key: string, signal?: AbortSignal): Promise<PlaceLookupResult> {
    const cached = await cache.get(key);
    if (cached !== undefined) return { ok: true, place: cached, key, source: "cache" };
    // One request at a time: each waits for the one before, whatever that one's outcome.
    const result = queue.then(() => request(position, key, signal));
    queue = result.catch(() => undefined);
    return result;
  }

  return async (position, lookupOptions = {}) => {
    const key = getPlaceKey(position, options.decimals);
    // Registered before the cache is read, so lookups of one key that start together share one request.
    const pending = inFlight.get(key);
    if (pending !== undefined) return pending;
    const result = lookUp(position, key, lookupOptions.signal);
    inFlight.set(key, result);
    try {
      return await result;
    } finally {
      inFlight.delete(key);
    }
  };
}

const nominatimSchema = z.looseObject({
  error: z.unknown().optional(),
  name: z.string().nullish(),
  display_name: z.string().nullish(),
  address: z.record(z.string(), z.unknown()).nullish(),
});

const LOCALITY_KEYS = ["city", "town", "village", "municipality", "hamlet", "suburb", "county"] as const;
const REGION_KEYS = ["state", "province", "region", "state_district"] as const;

function pickText(address: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = address[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}

/** Nominatim's `jsonv2` reverse answer as a place; null for its "Unable to geocode" error or an answer with no name at all. */
export function readNominatimPlace(json: unknown): PlaceName | null {
  const parsed = nominatimSchema.safeParse(json);
  if (!parsed.success || parsed.data.error !== undefined) return null;
  const address = parsed.data.address ?? {};
  const locality = pickText(address, LOCALITY_KEYS);
  const region = pickText(address, REGION_KEYS);
  const country = pickText(address, ["country"]);
  const code = pickText(address, ["country_code"]);
  const rawName = parsed.data.name?.trim() ?? "";
  const name = rawName === "" || rawName === locality ? null : rawName;
  const parts = [locality, name].filter((part): part is string => part !== null);
  const label = parts.length > 0 ? parts.join(", ") : (region ?? country ?? parsed.data.display_name?.trim() ?? "");
  if (label === "") return null;
  return { label, name, locality, region, country, countryCode: code?.toLowerCase() ?? null };
}

export interface NominatimOptions {
  /** Identifies the app to Nominatim, as its policy requires (`my-app/1.2 (+https://my-app.example)`). */
  userAgent: string;
  baseUrl?: string;
  /** `Accept-Language` for the names (`pl,en`). */
  language?: string;
  /** Nominatim's detail level: 18 a building, 16 a street, 10 a city. */
  zoom?: number;
  fetch?: typeof globalThis.fetch;
}

export const NOMINATIM_URL = "https://nominatim.openstreetmap.org";

/** The URL without its trailing slashes; a loop, not a regular expression, so a long run of slashes stays linear. */
function trimTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") end -= 1;
  return url.slice(0, end);
}

/** A reverse geocoder on Nominatim's `/reverse` (`format=jsonv2`). Throws on an empty user agent: a bug, not a failure. */
export function createNominatimGeocoder(options: NominatimOptions): ReverseGeocode {
  if (options.userAgent.trim() === "") throw new Error("createNominatimGeocoder: Nominatim's usage policy needs an identifying userAgent");
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const baseUrl = trimTrailingSlashes(options.baseUrl ?? NOMINATIM_URL);
  return async (position, { signal }) => {
    const url = new URL(`${baseUrl}/reverse`);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", position.latitude.toFixed(6));
    url.searchParams.set("lon", position.longitude.toFixed(6));
    url.searchParams.set("zoom", String(options.zoom ?? 17));
    url.searchParams.set("addressdetails", "1");
    const headers: Record<string, string> = { "User-Agent": options.userAgent, Accept: "application/json" };
    if (options.language !== undefined) headers["Accept-Language"] = options.language;
    let response: Response;
    try {
      response = await fetchImpl(url, { headers, ...(signal === undefined ? {} : { signal }) });
    } catch (error) {
      if (signal?.aborted === true) throw error;
      return { ok: false, error: `Nominatim reverse for ${position.latitude},${position.longitude} failed: ${String(error)}` };
    }
    if (!response.ok) return { ok: false, error: `Nominatim reverse for ${position.latitude},${position.longitude} answered HTTP ${String(response.status)}` };
    let json: unknown;
    try {
      json = await response.json();
    } catch (error) {
      return { ok: false, error: `Nominatim reverse for ${position.latitude},${position.longitude} answered no JSON: ${String(error)}` };
    }
    return { ok: true, place: readNominatimPlace(json) };
  };
}

/** A place found by its name: what it is called and where it is. */
export interface FoundPlace extends PlaceName {
  latitude: number;
  longitude: number;
}

export type SearchPlaceResult = { ok: true; places: FoundPlace[] } | { ok: false; error: string };

/**
 * Asks one geocoder for the places a name stands for ("Ha Long Bay"), best match first, at most `limit` (5 by default);
 * an empty list when it knows none. Resolves, never rejects (except on abort).
 */
export type SearchPlace = (query: string, options: { signal?: AbortSignal; limit?: number }) => Promise<SearchPlaceResult>;

/** The most places one search answers. */
export const MAX_PLACE_SEARCH_RESULTS = 10;

const nominatimHitSchema = nominatimSchema.extend({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) });

/** Nominatim's `jsonv2` search answer as places, in its order; an entry without a position or a name is left out. */
export function readNominatimSearch(json: unknown): FoundPlace[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((entry: unknown) => {
    const hit = nominatimHitSchema.safeParse(entry);
    if (!hit.success) return [];
    const place = readNominatimPlace(entry);
    return place === null ? [] : [{ ...place, latitude: hit.data.lat, longitude: hit.data.lon }];
  });
}

/** A place search on Nominatim's `/search` (`format=jsonv2`). Throws on an empty user agent: a bug, not a failure. */
export function createNominatimSearch(options: Omit<NominatimOptions, "zoom">): SearchPlace {
  if (options.userAgent.trim() === "") throw new Error("createNominatimSearch: Nominatim's usage policy needs an identifying userAgent");
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const baseUrl = trimTrailingSlashes(options.baseUrl ?? NOMINATIM_URL);
  return async (query, { signal, limit }) => {
    const text = query.trim();
    if (text === "") return { ok: true, places: [] };
    const url = new URL(`${baseUrl}/search`);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("q", text);
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", String(Math.min(Math.max(Math.trunc(limit ?? 5), 1), MAX_PLACE_SEARCH_RESULTS)));
    const headers: Record<string, string> = { "User-Agent": options.userAgent, Accept: "application/json" };
    if (options.language !== undefined) headers["Accept-Language"] = options.language;
    let response: Response;
    try {
      response = await fetchImpl(url, { headers, ...(signal === undefined ? {} : { signal }) });
    } catch (error) {
      if (signal?.aborted === true) throw error;
      return { ok: false, error: `Nominatim search for "${text}" failed: ${String(error)}` };
    }
    if (!response.ok) return { ok: false, error: `Nominatim search for "${text}" answered HTTP ${String(response.status)}` };
    let json: unknown;
    try {
      json = await response.json();
    } catch (error) {
      return { ok: false, error: `Nominatim search for "${text}" answered no JSON: ${String(error)}` };
    }
    return { ok: true, places: readNominatimSearch(json) };
  };
}
