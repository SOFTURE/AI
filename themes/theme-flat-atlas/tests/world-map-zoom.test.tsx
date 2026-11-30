// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MapControls, useMapView, type MapView } from "../src/index.js";
import { WorldMap, type WorldMapProps } from "../src/world-map.js";

afterEach(() => {
  cleanup();
});

const PLACES = [{ key: "lisbon", longitude: -9.14, latitude: 38.72, status: "visited" as const, label: "Lisbon" }];

function stubBox(element: Element) {
  element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 500, right: 1000, bottom: 500, x: 0, y: 0, toJSON: () => ({}) });
}

/** A wheel event with its deltas: happy-dom's WheelEvent drops them from the init. */
function fireWheel(target: Element, init: { readonly deltaY: number; readonly clientX: number; readonly clientY: number }): boolean {
  const event = new Event("wheel", { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    deltaY: { value: init.deltaY },
    deltaMode: { value: 0 },
    clientX: { value: init.clientX },
    clientY: { value: init.clientY },
  });
  return target.dispatchEvent(event);
}

function renderMap(props: Partial<WorldMapProps> = {}) {
  const view = render(<WorldMap label="map" countries={{ "616": "visited" }} places={PLACES} {...props} />);
  const viewport = view.container.querySelector<HTMLElement>('[data-slot="world-map"] > div');
  const svg = view.container.querySelector<SVGSVGElement>('[data-slot="world-map"] svg');
  const overlay = view.container.querySelector<HTMLElement>('[data-slot="world-map"] svg + div');
  if (viewport === null || svg === null || overlay === null) throw new Error("WorldMap did not render its viewport, drawing and overlay");
  stubBox(viewport);
  return { view, viewport, svg, overlay };
}

describe("WorldMap zoom and pan", () => {
  it("keeps a map that is not zoomable as it was: no focus stop, no transform, the phone minimum", () => {
    const { viewport, svg } = renderMap();
    expect(viewport.hasAttribute("tabindex")).toBe(false);
    expect(viewport.className).toContain("min-w-map-min");
    expect(svg.getAttribute("style")).toBeNull();
  });

  it("draws a controlled view: the drawing translated and scaled, the overlay as large as the zoomed map", () => {
    const { viewport, svg, overlay } = renderMap({ isZoomable: true, view: { zoom: 2, x: 37.5, y: 50 } });
    expect(viewport.getAttribute("role")).toBe("group");
    expect(viewport.getAttribute("tabindex")).toBe("0");
    expect(viewport.getAttribute("aria-label")).toBe("map");
    expect(viewport.className).not.toContain("min-w-map-min");
    expect(svg.style.transform).toBe("translate(-25%, -50%) scale(2)");
    expect(svg.style.getPropertyValue("--map-zoom")).toBe("2");
    expect(overlay.style.left).toBe("-25%");
    expect(overlay.style.width).toBe("200%");
  });

  it("zooms with the wheel about the pointer and leaves the wheel to the page at the closest zoom", () => {
    const onViewChange = vi.fn<(view: MapView) => void>();
    const { viewport, view } = renderMap({ isZoomable: true, view: { zoom: 1, x: 50, y: 50 }, onViewChange });
    const isNotPrevented = fireWheel(viewport, { deltaY: -200, clientX: 250, clientY: 250 });
    expect(isNotPrevented).toBe(false);
    const next = onViewChange.mock.calls[0]?.[0];
    expect(next?.zoom).toBeGreaterThan(1);
    // The map point under the pointer (25 % across) stays under it.
    expect((next?.x ?? 0) + (25 - 50) / (next?.zoom ?? 1)).toBeCloseTo(25);
    onViewChange.mockClear();
    view.rerender(<WorldMap label="map" countries={{}} isZoomable view={{ zoom: 8, x: 50, y: 50 }} onViewChange={onViewChange} />);
    expect(fireWheel(viewport, { deltaY: -200, clientX: 250, clientY: 250 })).toBe(true);
    expect(onViewChange).not.toHaveBeenCalled();
  });

  it("pans with a drag and swallows the click that ends it, while a plain click still reaches a pin", () => {
    const onViewChange = vi.fn<(view: MapView) => void>();
    const onPlaceClick = vi.fn();
    renderMap({ isZoomable: true, view: { zoom: 2, x: 50, y: 50 }, onViewChange, onPlaceClick });
    const pin = screen.getByRole("button", { name: "Lisbon" });
    fireEvent.pointerDown(pin, { pointerId: 1, pointerType: "touch", clientX: 500, clientY: 250 });
    fireEvent.pointerMove(pin, { pointerId: 1, pointerType: "touch", clientX: 502, clientY: 250 });
    expect(onViewChange).not.toHaveBeenCalled();
    fireEvent.pointerMove(pin, { pointerId: 1, pointerType: "touch", clientX: 600, clientY: 250 });
    expect(onViewChange).toHaveBeenLastCalledWith({ zoom: 2, x: 45, y: 50 });
    fireEvent.pointerUp(pin, { pointerId: 1, pointerType: "touch", clientX: 600, clientY: 250 });
    fireEvent.click(pin);
    expect(onPlaceClick).not.toHaveBeenCalled();
    fireEvent.pointerDown(pin, { pointerId: 2, pointerType: "touch", clientX: 500, clientY: 250 });
    fireEvent.pointerUp(pin, { pointerId: 2, pointerType: "touch", clientX: 500, clientY: 250 });
    fireEvent.click(pin);
    expect(onPlaceClick).toHaveBeenCalledTimes(1);
  });

  it("does not report a country click after a drag that ends over it", () => {
    const onCountryClick = vi.fn();
    const { view } = renderMap({ isZoomable: true, view: { zoom: 2, x: 50, y: 50 }, onCountryClick });
    const poland = view.container.querySelector('path[data-id="616"]');
    if (poland === null) throw new Error("no Poland");
    fireEvent.pointerDown(poland, { pointerId: 1, pointerType: "mouse", button: 0, clientX: 500, clientY: 250 });
    fireEvent.pointerMove(poland, { pointerId: 1, pointerType: "mouse", clientX: 560, clientY: 250 });
    fireEvent.pointerUp(poland, { pointerId: 1, pointerType: "mouse", clientX: 560, clientY: 250 });
    fireEvent.click(poland);
    expect(onCountryClick).not.toHaveBeenCalled();
    fireEvent.click(poland);
    expect(onCountryClick).toHaveBeenCalledWith("616", expect.anything());
  });

  it("zooms with a pinch about the fingers' midpoint", () => {
    const onViewChange = vi.fn<(view: MapView) => void>();
    const { viewport } = renderMap({ isZoomable: true, view: { zoom: 1, x: 50, y: 50 }, onViewChange });
    fireEvent.pointerDown(viewport, { pointerId: 1, pointerType: "touch", clientX: 400, clientY: 250 });
    fireEvent.pointerDown(viewport, { pointerId: 2, pointerType: "touch", clientX: 600, clientY: 250 });
    fireEvent.pointerMove(viewport, { pointerId: 2, pointerType: "touch", clientX: 800, clientY: 250 });
    expect(onViewChange).toHaveBeenLastCalledWith({ zoom: 2, x: 55, y: 50 });
  });

  it("zooms, pans and resets from the keyboard on the map itself, without a controlled view", () => {
    const { viewport, svg } = renderMap({ isZoomable: true });
    fireEvent.keyDown(viewport, { key: "+" });
    expect(svg.style.transform).toBe("translate(-50%, -50%) scale(2)");
    fireEvent.keyDown(viewport, { key: "ArrowRight" });
    expect(svg.style.transform).toBe("translate(-60%, -50%) scale(2)");
    fireEvent.keyDown(screen.getByRole("button", { name: "Lisbon" }), { key: "-" });
    expect(svg.style.transform).toBe("translate(-60%, -50%) scale(2)");
    fireEvent.keyDown(viewport, { key: "0" });
    expect(svg.style.transform).toBe("translate(0%, 0%) scale(1)");
  });

  it("puts the country tag at the map point under the pointer when zoomed", () => {
    const { view } = renderMap({ isZoomable: true, view: { zoom: 2, x: 25, y: 25 }, countryLabels: { "616": "Polska" } });
    const poland = view.container.querySelector('path[data-id="616"]');
    if (poland === null) throw new Error("no Poland");
    fireEvent.pointerMove(poland, { pointerType: "mouse", clientX: 500, clientY: 250 });
    const tag = view.container.querySelector<HTMLElement>('[data-slot="world-map-country-tag"]');
    expect(tag?.style.left).toBe("25%");
    expect(tag?.style.top).toBe("25%");
  });

  it("shares one view between the map and MapControls through useMapView, the controls over the map", () => {
    function ZoomableMap() {
      const mapView = useMapView();
      return (
        <WorldMap
          label="map"
          countries={{}}
          {...mapView.mapProps}
          controls={<MapControls label="Map zoom" zoomInLabel="Zoom in" zoomOutLabel="Zoom out" resetLabel="Reset" {...mapView.controlsProps} />}
        />
      );
    }
    const view = render(<ZoomableMap />);
    const svg = view.container.querySelector("svg");
    const controls = screen.getByRole("group", { name: "Map zoom" });
    expect(controls.closest('[data-slot="world-map-controls"]')).not.toBeNull();
    expect(svg?.contains(controls)).toBe(false);
    expect(screen.getByRole("button", { name: "Reset" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(svg?.style.transform).toBe("translate(-50%, -50%) scale(2)");
    expect(screen.getByRole("button", { name: "Reset" }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(svg?.style.transform).toBe("translate(0%, 0%) scale(1)");
  });
});
