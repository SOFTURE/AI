"use client";

import { useCallback, useMemo, useState } from "react";

import {
  DEFAULT_MAX_ZOOM,
  DEFAULT_MIN_ZOOM,
  DEFAULT_ZOOM_STEP,
  START_MAP_VIEW,
  clampMapView,
  isStartMapView,
  zoomMapViewAt,
  type MapView,
} from "../map/map-view.js";

export interface UseMapViewOptions {
  /** The widest zoom; 1 (the whole map) by default and never below it. */
  readonly minZoom?: number;
  /** The closest zoom; 8 by default. */
  readonly maxZoom?: number;
  /** The factor of one zoom in or out (buttons, keys); 2 by default. */
  readonly step?: number;
  /** The first view; the whole map by default. Reset always returns to the whole map. */
  readonly initialView?: MapView;
}

export interface MapViewState {
  readonly view: MapView;
  /** Sets the view, clamped to the limits and the map. */
  readonly setView: (view: MapView) => void;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly reset: () => void;
  readonly isAtMinZoom: boolean;
  readonly isAtMaxZoom: boolean;
  readonly isAtStart: boolean;
  /** Spread into `WorldMap`: makes it zoomable and controlled by this state. */
  readonly mapProps: {
    readonly isZoomable: true;
    readonly view: MapView;
    readonly onViewChange: (view: MapView) => void;
    readonly minZoom: number;
    readonly maxZoom: number;
    readonly zoomStep: number;
  };
  /** Spread into `MapControls` next to its labels. */
  readonly controlsProps: {
    readonly onZoomIn: () => void;
    readonly onZoomOut: () => void;
    readonly onReset: () => void;
    readonly isAtMinZoom: boolean;
    readonly isAtMaxZoom: boolean;
    readonly isAtStart: boolean;
  };
}

const CENTRE = { x: 50, y: 50 };

/** The view of a zoomable `WorldMap`, shared with its `MapControls`: one state, two prop bundles. */
export function useMapView({ minZoom = DEFAULT_MIN_ZOOM, maxZoom = DEFAULT_MAX_ZOOM, step = DEFAULT_ZOOM_STEP, initialView = START_MAP_VIEW }: UseMapViewOptions = {}): MapViewState {
  const limits = useMemo(() => ({ minZoom, maxZoom }), [minZoom, maxZoom]);
  const [storedView, setStoredView] = useState<MapView>(() => clampMapView(initialView, limits));
  const view = clampMapView(storedView, limits);
  const setView = useCallback((next: MapView) => { setStoredView(clampMapView(next, limits)); }, [limits]);
  const zoomIn = useCallback(() => { setStoredView((current) => zoomMapViewAt(current, step, CENTRE, limits)); }, [step, limits]);
  const zoomOut = useCallback(() => { setStoredView((current) => zoomMapViewAt(current, 1 / step, CENTRE, limits)); }, [step, limits]);
  const reset = useCallback(() => { setStoredView(clampMapView(START_MAP_VIEW, limits)); }, [limits]);
  const effectiveMin = Math.max(1, minZoom);
  const isAtMinZoom = view.zoom <= effectiveMin;
  const isAtMaxZoom = view.zoom >= Math.max(effectiveMin, maxZoom);
  const isAtStart = isStartMapView(view);
  return {
    view,
    setView,
    zoomIn,
    zoomOut,
    reset,
    isAtMinZoom,
    isAtMaxZoom,
    isAtStart,
    mapProps: { isZoomable: true, view, onViewChange: setView, minZoom, maxZoom, zoomStep: step },
    controlsProps: { onZoomIn: zoomIn, onZoomOut: zoomOut, onReset: reset, isAtMinZoom, isAtMaxZoom, isAtStart },
  };
}
