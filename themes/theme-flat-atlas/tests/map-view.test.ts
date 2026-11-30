import { describe, expect, it } from "vitest";

import { START_MAP_VIEW, clampMapView, isStartMapView, panMapView, toMapTransform, zoomMapViewAt } from "../src/map/map-view.js";

const LIMITS = { minZoom: 1, maxZoom: 8 };

describe("clampMapView", () => {
  it("keeps the zoom between the limits and never below the whole map", () => {
    expect(clampMapView({ zoom: 20, x: 50, y: 50 }, LIMITS).zoom).toBe(8);
    expect(clampMapView({ zoom: 0.5, x: 50, y: 50 }, LIMITS).zoom).toBe(1);
    expect(clampMapView({ zoom: 0.5, x: 50, y: 50 }, { minZoom: 0.25, maxZoom: 8 }).zoom).toBe(1);
  });

  it("centres the whole map at zoom 1 and keeps a zoomed view inside the map", () => {
    expect(clampMapView({ zoom: 1, x: 10, y: 90 }, LIMITS)).toEqual(START_MAP_VIEW);
    expect(clampMapView({ zoom: 4, x: 0, y: 100 }, LIMITS)).toEqual({ zoom: 4, x: 12.5, y: 87.5 });
    expect(clampMapView({ zoom: 4, x: 30, y: 40 }, LIMITS)).toEqual({ zoom: 4, x: 30, y: 40 });
  });
});

describe("zoomMapViewAt", () => {
  it("keeps the map point under the anchor where it was", () => {
    const view = zoomMapViewAt(START_MAP_VIEW, 2, { x: 25, y: 50 }, LIMITS);
    expect(view).toEqual({ zoom: 2, x: 37.5, y: 50 });
    // The point under the anchor: centre + (anchor - 50) / zoom.
    expect(view.x + (25 - 50) / view.zoom).toBe(25);
  });

  it("stops at the limits and clamps the centre", () => {
    expect(zoomMapViewAt({ zoom: 8, x: 50, y: 50 }, 2, { x: 0, y: 0 }, LIMITS)).toEqual({ zoom: 8, x: 50, y: 50 });
    expect(zoomMapViewAt({ zoom: 2, x: 30, y: 30 }, 0.5, { x: 50, y: 50 }, LIMITS)).toEqual(START_MAP_VIEW);
  });
});

describe("panMapView", () => {
  it("moves the centre by viewport percent divided by the zoom, within the map", () => {
    expect(panMapView({ zoom: 2, x: 50, y: 50 }, 10, -20, LIMITS)).toEqual({ zoom: 2, x: 45, y: 60 });
    expect(panMapView({ zoom: 2, x: 50, y: 50 }, 500, 500, LIMITS)).toEqual({ zoom: 2, x: 25, y: 25 });
    expect(panMapView(START_MAP_VIEW, 30, 30, LIMITS)).toEqual(START_MAP_VIEW);
  });
});

describe("isStartMapView", () => {
  it("is true for the whole map only", () => {
    expect(isStartMapView(START_MAP_VIEW)).toBe(true);
    expect(isStartMapView({ zoom: 1.0000001, x: 50, y: 50 })).toBe(true);
    expect(isStartMapView({ zoom: 2, x: 50, y: 50 })).toBe(false);
  });
});

describe("toMapTransform", () => {
  it("translates and scales the stage and sizes the overlay so the centre lands mid-viewport", () => {
    expect(toMapTransform(START_MAP_VIEW)).toEqual({ stage: "translate(0%, 0%) scale(1)", overlay: { left: "0%", top: "0%", width: "100%", height: "100%" } });
    expect(toMapTransform({ zoom: 2, x: 37.5, y: 50 })).toEqual({
      stage: "translate(-25%, -50%) scale(2)",
      overlay: { left: "-25%", top: "-50%", width: "200%", height: "200%" },
    });
  });
});
