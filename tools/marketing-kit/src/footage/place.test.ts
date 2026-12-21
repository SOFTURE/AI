import { describe, expect, it, vi } from "vitest";

import { createMemoryPlaceCache, createNominatimGeocoder, createNominatimSearch, createPlaceLookup, getPlaceKey, MAX_PLACE_SEARCH_RESULTS, readNominatimPlace, readNominatimSearch, type PlaceName, type ReverseGeocode } from "./place.js";

const AIRPORT: PlaceName = { label: "Bang Phli, Suvarnabhumi Airport", name: "Suvarnabhumi Airport", locality: "Bang Phli", region: "Samut Prakan Province", country: "Thailand", countryCode: "th" };

const SPOT = { latitude: 13.69, longitude: 100.7501 };

/** A clock that only moves when the lookup sleeps, so the spacing of requests is exact. */
function createFakeTime() {
  let nowMs = 1_000_000;
  const sleeps: number[] = [];
  return {
    now: () => nowMs,
    sleep: (ms: number) => {
      sleeps.push(ms);
      nowMs += ms;
      return Promise.resolve();
    },
    advance: (ms: number) => {
      nowMs += ms;
    },
    sleeps,
  };
}

describe("getPlaceKey", () => {
  it("rounds to three decimals by default and to the given ones", () => {
    expect(getPlaceKey(SPOT)).toBe("13.690,100.750");
    expect(getPlaceKey({ latitude: 13.69049, longitude: 100.75049 })).toBe("13.690,100.750");
    expect(getPlaceKey({ latitude: -33.85681, longitude: 151.21532 }, 4)).toBe("-33.8568,151.2153");
  });

  it("gives one key to the spot on either side of zero", () => {
    expect(getPlaceKey({ latitude: -0.0001, longitude: 0.0001 })).toBe("0.000,0.000");
  });
});

describe("createMemoryPlaceCache", () => {
  it("keeps places and misses, and forgets the oldest key past its size", async () => {
    const cache = createMemoryPlaceCache(2);
    await cache.set("a", AIRPORT);
    await cache.set("b", null);
    expect(await cache.get("a")).toEqual(AIRPORT);
    expect(await cache.get("b")).toBeNull();
    await cache.set("a", AIRPORT);
    await cache.set("c", null);
    expect(await cache.get("b")).toBeUndefined();
    expect(await cache.get("a")).toEqual(AIRPORT);
    expect(await cache.get("c")).toBeNull();
  });

  it("holds a thousand keys by default", async () => {
    const cache = createMemoryPlaceCache();
    for (let index = 0; index <= 1000; index += 1) await cache.set(String(index), null);
    expect(await cache.get("0")).toBeUndefined();
    expect(await cache.get("1")).toBeNull();
  });
});

describe("createPlaceLookup", () => {
  it("makes one request for fifty clips shot at one spot, together and one after another", async () => {
    const reverseGeocode = vi.fn<ReverseGeocode>(() => Promise.resolve({ ok: true, place: AIRPORT }));
    const time = createFakeTime();
    const lookupPlace = createPlaceLookup({ reverseGeocode, now: time.now, sleep: time.sleep });
    const together = await Promise.all(Array.from({ length: 25 }, (_, index) => lookupPlace({ latitude: 13.69 + index * 0.00001, longitude: 100.7501 })));
    const after = [];
    for (let index = 0; index < 25; index += 1) after.push(await lookupPlace(SPOT));
    expect(reverseGeocode).toHaveBeenCalledTimes(1);
    expect(reverseGeocode).toHaveBeenCalledWith(SPOT, {});
    expect(together.every((result) => result.ok && result.place === AIRPORT && result.source === "geocoder")).toBe(true);
    expect(after.every((result) => result.ok && result.place === AIRPORT && result.source === "cache" && result.key === "13.690,100.750")).toBe(true);
  });

  it("spaces requests for different spots by the interval", async () => {
    const reverseGeocode = vi.fn<ReverseGeocode>(() => Promise.resolve({ ok: true, place: null }));
    const time = createFakeTime();
    const lookupPlace = createPlaceLookup({ reverseGeocode, now: time.now, sleep: time.sleep });
    await Promise.all([lookupPlace({ latitude: 1, longitude: 1 }), lookupPlace({ latitude: 2, longitude: 2 }), lookupPlace({ latitude: 3, longitude: 3 })]);
    expect(reverseGeocode).toHaveBeenCalledTimes(3);
    expect(time.sleeps).toEqual([1000, 1000]);
    time.advance(400);
    await lookupPlace({ latitude: 4, longitude: 4 });
    time.advance(5000);
    await lookupPlace({ latitude: 5, longitude: 5 });
    expect(time.sleeps).toEqual([1000, 1000, 600]);
  });

  it("takes its own interval and key precision", async () => {
    const reverseGeocode = vi.fn<ReverseGeocode>(() => Promise.resolve({ ok: true, place: null }));
    const time = createFakeTime();
    const lookupPlace = createPlaceLookup({ reverseGeocode, now: time.now, sleep: time.sleep, minIntervalMs: 250, decimals: 1 });
    expect((await lookupPlace({ latitude: 1.04, longitude: 1 })).key).toBe("1.0,1.0");
    await lookupPlace({ latitude: 1.01, longitude: 1 });
    await lookupPlace({ latitude: 1.2, longitude: 1 });
    expect(reverseGeocode).toHaveBeenCalledTimes(2);
    expect(time.sleeps).toEqual([250]);
  });

  it("caches a known miss but not a failure, and keeps going after a failure", async () => {
    const reverseGeocode = vi
      .fn<ReverseGeocode>()
      .mockResolvedValueOnce({ ok: false, error: "Nominatim answered HTTP 503" })
      .mockResolvedValueOnce({ ok: true, place: null })
      .mockResolvedValueOnce({ ok: true, place: AIRPORT });
    const time = createFakeTime();
    const lookupPlace = createPlaceLookup({ reverseGeocode, now: time.now, sleep: time.sleep });
    expect(await lookupPlace(SPOT)).toEqual({ ok: false, error: "Nominatim answered HTTP 503", key: "13.690,100.750" });
    expect(await lookupPlace(SPOT)).toEqual({ ok: true, place: null, key: "13.690,100.750", source: "geocoder" });
    expect(await lookupPlace(SPOT)).toEqual({ ok: true, place: null, key: "13.690,100.750", source: "cache" });
    expect(await lookupPlace({ latitude: 50, longitude: 20 })).toMatchObject({ ok: true, place: AIRPORT });
    expect(reverseGeocode).toHaveBeenCalledTimes(3);
  });

  it("reads and fills a cache the app passes, and serves its entries without a request", async () => {
    const stored = new Map<string, PlaceName | null>([["13.690,100.750", AIRPORT]]);
    const cache = { get: (key: string) => Promise.resolve(stored.get(key)), set: vi.fn((key: string, place: PlaceName | null) => Promise.resolve(void stored.set(key, place))) };
    const reverseGeocode = vi.fn<ReverseGeocode>(() => Promise.resolve({ ok: true, place: null }));
    const lookupPlace = createPlaceLookup({ reverseGeocode, cache });
    expect(await lookupPlace(SPOT)).toEqual({ ok: true, place: AIRPORT, key: "13.690,100.750", source: "cache" });
    await lookupPlace({ latitude: 10, longitude: 10 });
    expect(cache.set).toHaveBeenCalledWith("10.000,10.000", null);
    expect(reverseGeocode).toHaveBeenCalledTimes(1);
  });

  it("sleeps for real by default and passes the signal on", async () => {
    vi.useFakeTimers();
    try {
      const reverseGeocode = vi.fn<ReverseGeocode>(() => Promise.resolve({ ok: true, place: null }));
      const lookupPlace = createPlaceLookup({ reverseGeocode, minIntervalMs: 50 });
      const controller = new AbortController();
      await lookupPlace({ latitude: 1, longitude: 1 }, { signal: controller.signal });
      const second = lookupPlace({ latitude: 2, longitude: 2 }, { signal: controller.signal });
      await vi.advanceTimersByTimeAsync(50);
      await second;
      expect(reverseGeocode).toHaveBeenNthCalledWith(2, { latitude: 2, longitude: 2 }, { signal: controller.signal });
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects a lookup aborted while it waits for its turn, and the next one still runs", async () => {
    vi.useFakeTimers();
    try {
      const reverseGeocode = vi.fn<ReverseGeocode>(() => Promise.resolve({ ok: true, place: null }));
      const lookupPlace = createPlaceLookup({ reverseGeocode, minIntervalMs: 1000 });
      await lookupPlace({ latitude: 1, longitude: 1 });
      const controller = new AbortController();
      const waiting = lookupPlace({ latitude: 2, longitude: 2 }, { signal: controller.signal });
      const rejected = expect(waiting).rejects.toThrow("stop");
      await vi.advanceTimersByTimeAsync(10);
      controller.abort(new Error("stop"));
      await rejected;
      const aborted = new AbortController();
      aborted.abort(new Error("already"));
      await expect(lookupPlace({ latitude: 3, longitude: 3 }, { signal: aborted.signal })).rejects.toThrow("already");
      const next = lookupPlace({ latitude: 4, longitude: 4 });
      await vi.advanceTimersByTimeAsync(1000);
      expect(await next).toMatchObject({ ok: true, source: "geocoder" });
      expect(reverseGeocode).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("readNominatimPlace", () => {
  it("names a venue with its locality", () => {
    const json = {
      name: "Suvarnabhumi Airport",
      display_name: "Suvarnabhumi Airport, Bang Phli, Samut Prakan Province, 10540, Thailand",
      address: { aeroway: "Suvarnabhumi Airport", town: "Bang Phli", state: "Samut Prakan Province", country: "Thailand", country_code: "TH" },
    };
    expect(readNominatimPlace(json)).toEqual(AIRPORT);
  });

  it("answers a city alone when the name is the city, and the city before the town", () => {
    expect(readNominatimPlace({ name: "Bangkok", address: { city: "Bangkok", town: "Other", country: "Thailand", country_code: "th" } })).toEqual({ label: "Bangkok", name: null, locality: "Bangkok", region: null, country: "Thailand", countryCode: "th" });
    expect(readNominatimPlace({ name: "", address: { village: "Ban Rak Thai", province: "Mae Hong Son" } })).toEqual({ label: "Ban Rak Thai", name: null, locality: "Ban Rak Thai", region: "Mae Hong Son", country: null, countryCode: null });
  });

  it("falls back to the region, the country and the display name", () => {
    expect(readNominatimPlace({ name: null, address: { state: "Bali", country: "Indonesia" } })?.label).toBe("Bali");
    expect(readNominatimPlace({ address: { country: "Indonesia", country_code: "id" } })?.label).toBe("Indonesia");
    expect(readNominatimPlace({ display_name: " Somewhere at sea " })?.label).toBe("Somewhere at sea");
    expect(readNominatimPlace({ name: "Lone Rock", address: { state: 7 } })).toEqual({ label: "Lone Rock", name: "Lone Rock", locality: null, region: null, country: null, countryCode: null });
  });

  it("answers no place for an error, an empty answer or an odd shape", () => {
    expect(readNominatimPlace({ error: "Unable to geocode" })).toBeNull();
    expect(readNominatimPlace({})).toBeNull();
    expect(readNominatimPlace({ name: 5 })).toBeNull();
    expect(readNominatimPlace("nope")).toBeNull();
  });
});

describe("createNominatimGeocoder", () => {
  function answer(body: unknown, status = 200) {
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }

  it("asks /reverse with the user agent, the language and the position, and reads the answer", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(answer({ name: "Bangkok", address: { city: "Bangkok" } })));
    const reverseGeocode = createNominatimGeocoder({ userAgent: "test-app/1.0", language: "pl,en", baseUrl: "https://geo.example/", fetch });
    expect(await reverseGeocode(SPOT, {})).toEqual({ ok: true, place: { label: "Bangkok", name: null, locality: "Bangkok", region: null, country: null, countryCode: null } });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect((url as URL).href).toBe("https://geo.example/reverse?format=jsonv2&lat=13.690000&lon=100.750100&zoom=17&addressdetails=1");
    expect(init?.headers).toEqual({ "User-Agent": "test-app/1.0", Accept: "application/json", "Accept-Language": "pl,en" });
  });

  it("drops every trailing slash of the base URL, a long run of them too", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(answer({ error: "Unable to geocode" })));
    const reverseGeocode = createNominatimGeocoder({ userAgent: "test-app/1.0", baseUrl: `https://geo.example/nominatim${"/".repeat(10_000)}`, fetch });
    await reverseGeocode(SPOT, {});
    const [url] = fetch.mock.calls[0] ?? [];
    expect((url as URL).href).toBe("https://geo.example/nominatim/reverse?format=jsonv2&lat=13.690000&lon=100.750100&zoom=17&addressdetails=1");
  });

  it("uses Nominatim, its own zoom and the signal, without a language", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(answer({ error: "Unable to geocode" })));
    const controller = new AbortController();
    const reverseGeocode = createNominatimGeocoder({ userAgent: "test-app/1.0", zoom: 10, fetch });
    expect(await reverseGeocode(SPOT, { signal: controller.signal })).toEqual({ ok: true, place: null });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect((url as URL).href).toBe("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=13.690000&lon=100.750100&zoom=10&addressdetails=1");
    expect(init).toEqual({ headers: { "User-Agent": "test-app/1.0", Accept: "application/json" }, signal: controller.signal });
  });

  it("answers an HTTP error, a failed request and a body that is not JSON as values", async () => {
    const failing = createNominatimGeocoder({ userAgent: "a", fetch: () => Promise.resolve(answer("busy", 429)) });
    expect(await failing(SPOT, {})).toEqual({ ok: false, error: "Nominatim reverse for 13.69,100.7501 answered HTTP 429" });
    const offline = createNominatimGeocoder({ userAgent: "a", fetch: () => Promise.reject(new Error("getaddrinfo ENOTFOUND")) });
    expect(await offline(SPOT, {})).toEqual({ ok: false, error: "Nominatim reverse for 13.69,100.7501 failed: Error: getaddrinfo ENOTFOUND" });
    const garbled = createNominatimGeocoder({ userAgent: "a", fetch: () => Promise.resolve(answer("<html>")) });
    const result = await garbled(SPOT, {});
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.startsWith("Nominatim reverse for 13.69,100.7501 answered no JSON: ")).toBe(true);
  });

  it("rethrows an abort and refuses an empty user agent", async () => {
    const controller = new AbortController();
    controller.abort(new Error("stop"));
    const reverseGeocode = createNominatimGeocoder({ userAgent: "a", fetch: () => Promise.reject(new Error("stop")) });
    await expect(reverseGeocode(SPOT, { signal: controller.signal })).rejects.toThrow("stop");
    expect(() => createNominatimGeocoder({ userAgent: " " })).toThrow("createNominatimGeocoder: Nominatim's usage policy needs an identifying userAgent");
  });

  it("uses the global fetch when none is given", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer({ address: { country: "Poland" } }));
    try {
      expect(await createNominatimGeocoder({ userAgent: "a" })(SPOT, {})).toMatchObject({ ok: true, place: { label: "Poland" } });
    } finally {
      spy.mockRestore();
    }
  });
});

describe("readNominatimSearch", () => {
  it("reads every hit with its position, in the answer's order", () => {
    const json = [
      { name: "Ha Long Bay", lat: "20.9101", lon: "107.1839", address: { state: "Quang Ninh Province", country: "Vietnam", country_code: "vn" } },
      { name: "Bangkok", lat: 13.75, lon: 100.5, address: { city: "Bangkok" } },
    ];
    expect(readNominatimSearch(json)).toEqual([
      { label: "Ha Long Bay", name: "Ha Long Bay", locality: null, region: "Quang Ninh Province", country: "Vietnam", countryCode: "vn", latitude: 20.9101, longitude: 107.1839 },
      { label: "Bangkok", name: null, locality: "Bangkok", region: null, country: null, countryCode: null, latitude: 13.75, longitude: 100.5 },
    ]);
  });

  it("leaves out a hit without a position, out of range, or without a name", () => {
    const json = [{ name: "No position" }, { name: "Too far north", lat: "91", lon: "0" }, { name: "Too far east", lat: "0", lon: "181" }, { lat: "1", lon: "2" }, "nope", { name: "Kept", lat: "-90", lon: "-180" }];
    expect(readNominatimSearch(json).map((place) => place.label)).toEqual(["Kept"]);
  });

  it("answers no places for an answer that is not a list", () => {
    expect(readNominatimSearch({ error: "bad" })).toEqual([]);
    expect(readNominatimSearch(null)).toEqual([]);
  });
});

describe("createNominatimSearch", () => {
  function answer(body: unknown, status = 200) {
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }

  it("asks /search with the trimmed name, the limit, the user agent and the language", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(answer([{ name: "Ha Long Bay", lat: "20.9", lon: "107.1" }])));
    const searchPlace = createNominatimSearch({ userAgent: "test-app/1.0", language: "pl,en", baseUrl: "https://geo.example//", fetch });
    expect(await searchPlace("  Ha Long Bay ", { limit: 3 })).toEqual({ ok: true, places: [{ label: "Ha Long Bay", name: "Ha Long Bay", locality: null, region: null, country: null, countryCode: null, latitude: 20.9, longitude: 107.1 }] });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect((url as URL).href).toBe("https://geo.example/search?format=jsonv2&q=Ha+Long+Bay&addressdetails=1&limit=3");
    expect(init).toEqual({ headers: { "User-Agent": "test-app/1.0", Accept: "application/json", "Accept-Language": "pl,en" } });
  });

  it("asks Nominatim for 5 by default, at least 1 and at most the cap, with the signal", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(answer([])));
    const controller = new AbortController();
    const searchPlace = createNominatimSearch({ userAgent: "a", fetch });
    expect(await searchPlace("Hue", { signal: controller.signal })).toEqual({ ok: true, places: [] });
    await searchPlace("Hue", { limit: 0 });
    await searchPlace("Hue", { limit: 99.7 });
    await searchPlace("Hue", { limit: 2.9 });
    const limits = fetch.mock.calls.map(([url]) => (url as URL).searchParams.get("limit"));
    expect(limits).toEqual(["5", "1", String(MAX_PLACE_SEARCH_RESULTS), "2"]);
    expect((fetch.mock.calls[0]?.[0] as URL).origin).toBe("https://nominatim.openstreetmap.org");
    expect(fetch.mock.calls[0]?.[1]).toEqual({ headers: { "User-Agent": "a", Accept: "application/json" }, signal: controller.signal });
  });

  it("answers an empty name with no places, without asking", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    expect(await createNominatimSearch({ userAgent: "a", fetch })("   ", {})).toEqual({ ok: true, places: [] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers an HTTP error, a failed request and a body that is not JSON as values", async () => {
    const failing = createNominatimSearch({ userAgent: "a", fetch: () => Promise.resolve(answer("busy", 429)) });
    expect(await failing("Hue", {})).toEqual({ ok: false, error: 'Nominatim search for "Hue" answered HTTP 429' });
    const offline = createNominatimSearch({ userAgent: "a", fetch: () => Promise.reject(new Error("getaddrinfo ENOTFOUND")) });
    expect(await offline("Hue", {})).toEqual({ ok: false, error: 'Nominatim search for "Hue" failed: Error: getaddrinfo ENOTFOUND' });
    const garbled = createNominatimSearch({ userAgent: "a", fetch: () => Promise.resolve(answer("<html>")) });
    const result = await garbled("Hue", {});
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.startsWith('Nominatim search for "Hue" answered no JSON: ')).toBe(true);
  });

  it("rethrows an abort and refuses an empty user agent", async () => {
    const controller = new AbortController();
    controller.abort(new Error("stop"));
    const searchPlace = createNominatimSearch({ userAgent: "a", fetch: () => Promise.reject(new Error("stop")) });
    await expect(searchPlace("Hue", { signal: controller.signal })).rejects.toThrow("stop");
    expect(() => createNominatimSearch({ userAgent: "" })).toThrow("createNominatimSearch: Nominatim's usage policy needs an identifying userAgent");
  });

  it("uses the global fetch when none is given", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer([{ name: "Hue", lat: "16.46", lon: "107.59" }]));
    try {
      expect(await createNominatimSearch({ userAgent: "a" })("Hue", {})).toMatchObject({ ok: true, places: [{ label: "Hue" }] });
    } finally {
      spy.mockRestore();
    }
  });
});
