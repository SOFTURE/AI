// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useMapView } from "../src/index.js";

describe("useMapView", () => {
  it("starts on the whole map with zoom out and reset at their limits", () => {
    const { result } = renderHook(() => useMapView());
    expect(result.current.view).toEqual({ zoom: 1, x: 50, y: 50 });
    expect(result.current.isAtMinZoom).toBe(true);
    expect(result.current.isAtMaxZoom).toBe(false);
    expect(result.current.isAtStart).toBe(true);
  });

  it("zooms in and out by the step about the centre, stops at the limits and resets", () => {
    const { result } = renderHook(() => useMapView({ maxZoom: 4 }));
    act(() => { result.current.zoomIn(); });
    expect(result.current.view.zoom).toBe(2);
    act(() => { result.current.zoomIn(); });
    act(() => { result.current.zoomIn(); });
    expect(result.current.view.zoom).toBe(4);
    expect(result.current.isAtMaxZoom).toBe(true);
    act(() => { result.current.zoomOut(); });
    expect(result.current.view.zoom).toBe(2);
    act(() => { result.current.reset(); });
    expect(result.current.isAtStart).toBe(true);
  });

  it("clamps views it is given and hands out the props for WorldMap and MapControls", () => {
    const { result } = renderHook(() => useMapView({ step: 1.5, initialView: { zoom: 3, x: 0, y: 0 } }));
    expect(result.current.view.x).toBeCloseTo(50 / 3);
    act(() => { result.current.setView({ zoom: 99, x: 50, y: 50 }); });
    expect(result.current.view.zoom).toBe(8);
    expect(result.current.mapProps).toMatchObject({ isZoomable: true, view: result.current.view, minZoom: 1, maxZoom: 8, zoomStep: 1.5 });
    expect(result.current.controlsProps).toMatchObject({ isAtMaxZoom: true, isAtMinZoom: false, isAtStart: false });
    act(() => { result.current.controlsProps.onReset(); });
    expect(result.current.isAtStart).toBe(true);
  });
});
