/**
 * The view of a zoomable `WorldMap`: how far it is zoomed and which point of the map sits in the middle of its box.
 * Plain functions without React, so they also work in Server Components and tests.
 */
export interface MapView {
  /** 1 shows the whole map; 2 shows half its width. */
  readonly zoom: number;
  /** The point in the middle of the box, in percent of the map's width (0 at the left edge). */
  readonly x: number;
  /** The point in the middle of the box, in percent of the map's height (0 at the top edge). */
  readonly y: number;
}

export interface MapZoomLimits {
  readonly minZoom: number;
  readonly maxZoom: number;
}

/** A point in percent of the map's box (the viewport), e.g. where the pointer is. */
export interface MapViewportPoint {
  readonly x: number;
  readonly y: number;
}

export const START_MAP_VIEW: MapView = { zoom: 1, x: 50, y: 50 };
export const DEFAULT_MIN_ZOOM = 1;
export const DEFAULT_MAX_ZOOM = 8;
/** One press of zoom in or out doubles or halves the zoom. */
export const DEFAULT_ZOOM_STEP = 2;

const START_TOLERANCE = 1e-6;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** The view inside the limits and inside the map: never past its edges, never smaller than the whole map. */
export function clampMapView(view: MapView, limits: MapZoomLimits): MapView {
  const minZoom = Math.max(1, limits.minZoom);
  const zoom = clamp(view.zoom, minZoom, Math.max(minZoom, limits.maxZoom));
  const half = 50 / zoom;
  return { zoom, x: clamp(view.x, half, 100 - half), y: clamp(view.y, half, 100 - half) };
}

/** Zooms by `factor` keeping the map point under `anchor` (in percent of the box) where it is. */
export function zoomMapViewAt(view: MapView, factor: number, anchor: MapViewportPoint, limits: MapZoomLimits): MapView {
  const minZoom = Math.max(1, limits.minZoom);
  const zoom = clamp(view.zoom * factor, minZoom, Math.max(minZoom, limits.maxZoom));
  const pointX = view.x + (anchor.x - 50) / view.zoom;
  const pointY = view.y + (anchor.y - 50) / view.zoom;
  return clampMapView({ zoom, x: pointX - (anchor.x - 50) / zoom, y: pointY - (anchor.y - 50) / zoom }, limits);
}

/** Moves the map with a drag of `dx`, `dy` in percent of the box: the map follows the pointer. */
export function panMapView(view: MapView, dx: number, dy: number, limits: MapZoomLimits): MapView {
  return clampMapView({ zoom: view.zoom, x: view.x - dx / view.zoom, y: view.y - dy / view.zoom }, limits);
}

/** True when the view shows the whole map, as it starts. */
export function isStartMapView(view: MapView): boolean {
  return (
    Math.abs(view.zoom - START_MAP_VIEW.zoom) < START_TOLERANCE &&
    Math.abs(view.x - START_MAP_VIEW.x) < START_TOLERANCE &&
    Math.abs(view.y - START_MAP_VIEW.y) < START_TOLERANCE
  );
}

export interface MapTransform {
  /** The CSS transform of the map's drawing, with its origin at the top left corner. */
  readonly stage: string;
  /** The box of the layer over the map (pins, popovers): as large as the zoomed map, so percent positions hold. */
  readonly overlay: { readonly left: string; readonly top: string; readonly width: string; readonly height: string };
}

/** The CSS that shows `view`: the map point at its centre lands in the middle of the box. */
export function toMapTransform(view: MapView): MapTransform {
  const left = `${String(50 - view.zoom * view.x)}%`;
  const top = `${String(50 - view.zoom * view.y)}%`;
  const size = `${String(view.zoom * 100)}%`;
  return { stage: `translate(${left}, ${top}) scale(${String(view.zoom)})`, overlay: { left, top, width: size, height: size } };
}
