"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { cn } from "../lib/utils.js";
import { projectToMapPercent } from "../map/map-position.js";
import {
  DEFAULT_MAX_ZOOM,
  DEFAULT_MIN_ZOOM,
  DEFAULT_ZOOM_STEP,
  START_MAP_VIEW,
  clampMapView,
  panMapView,
  toMapTransform,
  zoomMapViewAt,
  type MapView,
  type MapZoomLimits,
} from "../map/map-view.js";
import { WORLD_COUNTRY_SHAPES, WORLD_GRATICULE_PATH, WORLD_MAP_VIEWBOX } from "../map/world-110m.js";

import { MapPin, type MapPinTag } from "./MapPin.js";
import type { TravelStatus } from "./status.js";

export interface WorldMapPlace {
  /** Unique among the places; handed back by `onPlaceClick`. */
  readonly key: string;
  readonly longitude: number;
  readonly latitude: number;
  readonly status: TravelStatus;
  /** The pin's accessible name: place, country, date in words. */
  readonly label: string;
  readonly tag?: MapPinTag;
}

export interface WorldMapProps {
  /** The map's accessible name; the list of countries as text stands beside the map. */
  readonly label: string;
  /** Country status by ISO 3166-1 numeric code as world-atlas writes it (`"616"` for Poland). */
  readonly countries: Readonly<Record<string, TravelStatus>>;
  /** Places as pins, in the order Tab should visit them (chronological). */
  readonly places?: readonly WorldMapPlace[];
  /** The place whose popover is open. */
  readonly selectedPlaceKey?: string;
  readonly onPlaceClick?: (key: string, event: MouseEvent<HTMLButtonElement>) => void;
  /**
   * Called on a click on a country with its numeric code (the key `countries` uses, `"616"` for Poland); a click on the
   * sea, a pin or an overlay calls nothing. Countries show a pointer while it is set. The shapes are not focusable: the
   * list of countries as text beside the map (e.g. `CountryChip` with `onClick`) is the keyboard path.
   */
  readonly onCountryClick?: (id: string, event: MouseEvent<HTMLDivElement>) => void;
  /** Draws the 10 degree graticule; on by default. */
  readonly hasGraticule?: boolean;
  /**
   * Fills its box instead of setting its own height: the map stands in the middle, as large as the whole 2:1 map fits
   * (never below the phone minimum, past which it scrolls). The box needs a height of its own, e.g. the screen under
   * the header.
   */
  readonly isFitted?: boolean;
  /**
   * How a fitted map fills its box: `contain` (the default) shows the whole map; `cover` fills the box's height as well,
   * as wide as twice the height, and scrolls sideways, for a phone where the map is the whole screen.
   */
  readonly fit?: "contain" | "cover";
  /**
   * Country names by the same numeric code, shown as a tag at the mouse pointer while it rests on that country (with
   * the country lifted a shade), on a device with a mouse; touch and pen never show it. A country without a name
   * shows no tag. The names are visual only: the map stays one image with its own label.
   */
  readonly countryLabels?: Readonly<Record<string, string>>;
  /**
   * Turns on zoom and pan: the wheel and a pinch zoom about the pointer, a drag pans, and the map itself takes focus
   * with `+`, `-`, `0` (the whole map) and the arrows. The view stays inside the map; a drag swallows the click that
   * ends it. A zoomable map always fits its box (no phone minimum, `fit` is ignored): zoom replaces the sideways scroll.
   * Off by default, and a map that is not zoomable keeps its markup.
   */
  readonly isZoomable?: boolean;
  /** The view of a controlled zoomable map, e.g. `useMapView().mapProps`; left out, the map keeps its own. */
  readonly view?: MapView;
  /** Called with every new view (already clamped): wheel, pinch, drag and keys. */
  readonly onViewChange?: (view: MapView) => void;
  /** The widest zoom; 1 (the whole map) by default and never below it. */
  readonly minZoom?: number;
  /** The closest zoom; 8 by default. */
  readonly maxZoom?: number;
  /** The factor of one zoom step from the keyboard; 2 by default. */
  readonly zoomStep?: number;
  /** Content in the bottom right corner of the map's box that does not move with the zoom, such as `MapControls`. */
  readonly controls?: ReactNode;
  /** Overlay content positioned in percent of the map, such as the open popover. */
  readonly children?: ReactNode;
  readonly className?: string;
}

// Map units divided by the zoom of a zoomable map (`--map-zoom` on the drawing), so borders stay hairline when zoomed in.
const EDGE_WIDTH = "stroke-[length:calc(0.6px/var(--map-zoom,1))]";
const GRATICULE_WIDTH = "stroke-[length:calc(0.5px/var(--map-zoom,1))]";

const COUNTRY_LOOK: Readonly<Record<TravelStatus | "land", string>> = {
  land: `fill-map-land stroke-map-edge ${EDGE_WIDTH}`,
  visited: `fill-visited stroke-map-edge ${EDGE_WIDTH}`,
  // The fill is the dotted pattern (`PlannedPattern`), set as an attribute, so no fill class here.
  planned: `stroke-map-edge ${EDGE_WIDTH}`,
};

/** The dotted pattern's cell in map units: one passport-blue dot on land every `PLANNED_DOT_STEP` units. */
const PLANNED_DOT_STEP = 4;
const PLANNED_DOT_RADIUS = 1.15;

/** The fill of a planned country: land with a grid of passport-blue dots, as a chart marks a hatched series. */
function PlannedPattern({ id }: { readonly id: string }) {
  return (
    <defs>
      <pattern id={id} data-slot="world-map-planned-pattern" width={PLANNED_DOT_STEP} height={PLANNED_DOT_STEP} patternUnits="userSpaceOnUse">
        <rect width={PLANNED_DOT_STEP} height={PLANNED_DOT_STEP} className="fill-map-land" />
        <circle cx={PLANNED_DOT_STEP / 2} cy={PLANNED_DOT_STEP / 2} r={PLANNED_DOT_RADIUS} className="fill-planned" />
      </pattern>
    </defs>
  );
}

/** A `useId` value as an SVG id that `url(#…)` can name: React's ids carry characters a fragment would need escaped. */
function toPatternId(reactId: string): string {
  return `fa-planned-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/**
 * A fitted map's box is a size container, so the map can take the smaller of its width and twice its height. Auto
 * margins centre the map and drop to zero once it is wider than the box, so it still scrolls from its own corner.
 */
const FITTED_BOX_LOOK = "grid h-full [container-type:size]";
const FITTED_MAP_LOOK: Readonly<Record<NonNullable<WorldMapProps["fit"]>, string>> = {
  contain: "m-auto w-[min(100cqw,200cqh)]",
  cover: "m-auto w-[max(100cqw,200cqh)]",
};

/**
 * The hero world map: Natural Earth 1:110m countries without Antarctica in the Natural Earth II projection, projected
 * at build time into a static 1000 x 500 SVG. Water is one colour, land is flat, a visited country is painted in the
 * stamp ink, a planned one is land dotted in passport blue. Pins and labels are HTML over the SVG.
 * On a phone the map keeps 720 px and scrolls sideways inside its own container, never the page. `isFitted` makes it
 * fill a box of a given height instead, for a map that is the whole screen; `fit="cover"` also fills its height.
 */
// Planned countries are drawn last, so their dots sit above the edges of the land around them.
const PAINT_ORDER: Record<TravelStatus | "land", number> = { land: 0, visited: 1, planned: 2 };

type CountryShape = (typeof WORLD_COUNTRY_SHAPES)[number];

function sortByPaintOrder(countries: WorldMapProps["countries"]): { readonly shape: CountryShape; readonly status: TravelStatus | undefined }[] {
  return WORLD_COUNTRY_SHAPES.map((shape) => ({ shape, status: shape.id === null ? undefined : countries[shape.id] })).sort(
    (a, b) => PAINT_ORDER[a.status ?? "land"] - PAINT_ORDER[b.status ?? "land"],
  );
}

interface HoveredCountry {
  readonly id: string;
  /** The pointer in percent of the map. */
  readonly x: number;
  readonly y: number;
}

/** The country under a mouse pointer, in percent of the map; `null` off a named country or for touch and pen. */
function findHoveredCountry(event: PointerEvent<HTMLDivElement>, labels: Readonly<Record<string, string>>, view: MapView): HoveredCountry | null {
  if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return null;
  const id = event.target.closest("path[data-id]")?.getAttribute("data-id");
  if (id === null || id === undefined || labels[id] === undefined) return null;
  const box = event.currentTarget.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return null;
  const viewportX = ((event.clientX - box.left) / box.width) * 100;
  const viewportY = ((event.clientY - box.top) / box.height) * 100;
  return { id, x: view.x + (viewportX - 50) / view.zoom, y: view.y + (viewportY - 50) / view.zoom };
}

/** A drag shorter than this, in pixels, is still a click. */
const DRAG_THRESHOLD = 4;
/** How much one pixel of wheel scrolls zooms: 100 px of wheel zoom by about 1.35. */
const WHEEL_ZOOM_RATE = 0.003;
/** How long after the last wheel event the map still counts as moved by a gesture, so steps animate again after. */
const WHEEL_SETTLE_MS = 200;
/** One arrow key pans by this share of the box, in percent. */
const KEY_PAN_STEP = 10;
const VIEWPORT_CENTRE = { x: 50, y: 50 };

interface PointerPoint {
  readonly x: number;
  readonly y: number;
}

interface Gesture {
  readonly pointers: Map<number, PointerPoint>;
  start: PointerPoint | null;
  isDragging: boolean;
  isClickSwallowed: boolean;
}

function toViewportPercent(point: PointerPoint, box: DOMRect): PointerPoint {
  return { x: ((point.x - box.left) / box.width) * 100, y: ((point.y - box.top) / box.height) * 100 };
}

function getMidpoint(a: PointerPoint, b: PointerPoint): PointerPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function getDistance(a: PointerPoint, b: PointerPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The view after one key, or `null` for a key the map does not use. */
function getKeyView(key: string, view: MapView, step: number, limits: MapZoomLimits): MapView | null {
  switch (key) {
    case "+":
    case "=":
      return zoomMapViewAt(view, step, VIEWPORT_CENTRE, limits);
    case "-":
    case "_":
      return zoomMapViewAt(view, 1 / step, VIEWPORT_CENTRE, limits);
    case "0":
      return clampMapView(START_MAP_VIEW, limits);
    case "ArrowLeft":
      return panMapView(view, KEY_PAN_STEP, 0, limits);
    case "ArrowRight":
      return panMapView(view, -KEY_PAN_STEP, 0, limits);
    case "ArrowUp":
      return panMapView(view, 0, KEY_PAN_STEP, limits);
    case "ArrowDown":
      return panMapView(view, 0, -KEY_PAN_STEP, limits);
    default:
      return null;
  }
}

function capturePointer(element: Element, pointerId: number): void {
  // A synthetic or already released pointer cannot be captured; the drag still works without the capture.
  try {
    element.setPointerCapture(pointerId);
  } catch {
    return;
  }
}

/** The controls sit in the map box's bottom right corner, above the pins and popovers, and never move with the zoom. */
const CONTROLS_LOOK = "absolute right-3 bottom-3 z-40 flex";
const ZOOMABLE_VIEWPORT_LOOK =
  "overflow-hidden select-none outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
const ANIMATED_STAGE_LOOK = "motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out";
const ANIMATED_OVERLAY_LOOK = "motion-safe:transition-[left,top,width,height] motion-safe:duration-200 motion-safe:ease-out";

/** The view, its changes and the pointer, wheel and key handlers of a zoomable map; inert when not zoomable. */
function useZoomableView({
  isZoomable,
  view,
  onViewChange,
  limits,
  zoomStep,
}: {
  readonly isZoomable: boolean;
  readonly view: MapView | undefined;
  readonly onViewChange: ((view: MapView) => void) | undefined;
  readonly limits: MapZoomLimits;
  readonly zoomStep: number;
}) {
  const [ownView, setOwnView] = useState<MapView>(START_MAP_VIEW);
  const [isGesturing, setIsGesturing] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture>({ pointers: new Map(), start: null, isDragging: false, isClickSwallowed: false });
  const currentView = isZoomable ? clampMapView(view ?? ownView, limits) : START_MAP_VIEW;
  // Handlers read the latest view and callbacks: several pointer events can arrive before the next render.
  const latestRef = useRef({ view: currentView, limits, onViewChange, isControlled: view !== undefined });
  latestRef.current = { view: currentView, limits, onViewChange, isControlled: view !== undefined };

  function changeView(next: MapView): void {
    const latest = latestRef.current;
    const clamped = clampMapView(next, latest.limits);
    latest.view = clamped;
    if (!latest.isControlled) setOwnView(clamped);
    latest.onViewChange?.(clamped);
  }
  const changeViewRef = useRef(changeView);
  changeViewRef.current = changeView;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!isZoomable || viewport === null) return;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    function onWheel(event: WheelEvent): void {
      if (viewport === null) return;
      const { view: latestView, limits: latestLimits } = latestRef.current;
      const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
      const factor = Math.exp(-pixels * WHEEL_ZOOM_RATE);
      const minZoom = Math.max(1, latestLimits.minZoom);
      // At a limit the wheel scrolls the page as usual.
      if (!Number.isFinite(factor) || factor === 1 || (factor > 1 && latestView.zoom >= Math.max(minZoom, latestLimits.maxZoom)) || (factor < 1 && latestView.zoom <= minZoom)) return;
      event.preventDefault();
      const box = viewport.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      setIsGesturing(true);
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => { setIsGesturing(false); }, WHEEL_SETTLE_MS);
      changeViewRef.current(zoomMapViewAt(latestView, factor, toViewportPercent({ x: event.clientX, y: event.clientY }, box), latestLimits));
    }
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(settleTimer);
      viewport.removeEventListener("wheel", onWheel);
    };
  }, [isZoomable]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>): void {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('[data-slot="world-map-controls"]') !== null) return;
    const gesture = gestureRef.current;
    const point = { x: event.clientX, y: event.clientY };
    gesture.pointers.set(event.pointerId, point);
    if (gesture.pointers.size === 1) {
      gesture.start = point;
      gesture.isDragging = false;
      gesture.isClickSwallowed = false;
    } else {
      // A second finger is a pinch: never a click, and both fingers stay with the map.
      gesture.isDragging = true;
      setIsGesturing(true);
      for (const pointerId of gesture.pointers.keys()) capturePointer(event.currentTarget, pointerId);
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
    const gesture = gestureRef.current;
    const previous = gesture.pointers.get(event.pointerId);
    if (previous === undefined) return;
    const point = { x: event.clientX, y: event.clientY };
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    if (!gesture.isDragging) {
      const start = gesture.start ?? previous;
      if (getDistance(start, point) < DRAG_THRESHOLD) return;
      gesture.isDragging = true;
      setIsGesturing(true);
      capturePointer(event.currentTarget, event.pointerId);
    }
    const others = [...gesture.pointers.entries()].filter(([pointerId]) => pointerId !== event.pointerId);
    gesture.pointers.set(event.pointerId, point);
    const { view: latestView, limits: latestLimits } = latestRef.current;
    const other = others[0]?.[1];
    if (other === undefined) {
      const panned = panMapView(latestView, ((point.x - previous.x) / box.width) * 100, ((point.y - previous.y) / box.height) * 100, latestLimits);
      changeViewRef.current(panned);
      return;
    }
    const before = getMidpoint(previous, other);
    const after = getMidpoint(point, other);
    const distanceBefore = getDistance(previous, other);
    const factor = distanceBefore === 0 ? 1 : getDistance(point, other) / distanceBefore;
    const panned = panMapView(latestView, ((after.x - before.x) / box.width) * 100, ((after.y - before.y) / box.height) * 100, latestLimits);
    changeViewRef.current(zoomMapViewAt(panned, factor, toViewportPercent(after, box), latestLimits));
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>): void {
    const gesture = gestureRef.current;
    if (!gesture.pointers.delete(event.pointerId)) return;
    if (gesture.isDragging) gesture.isClickSwallowed = true;
    const remaining = [...gesture.pointers.values()][0];
    if (remaining === undefined) {
      gesture.start = null;
      setIsGesturing(false);
    } else {
      gesture.start = remaining;
    }
  }

  function onClickCapture(event: MouseEvent<HTMLDivElement>): void {
    const gesture = gestureRef.current;
    if (!gesture.isClickSwallowed) return;
    gesture.isClickSwallowed = false;
    event.stopPropagation();
    event.preventDefault();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return;
    const next = getKeyView(event.key, latestRef.current.view, zoomStep, latestRef.current.limits);
    if (next === null) return;
    event.preventDefault();
    changeView(next);
  }

  return { view: currentView, isGesturing, viewportRef, onPointerDown, onPointerMove, onPointerEnd, onClickCapture, onKeyDown };
}

/** The id of the country a click landed on; `null` for the sea, a shape without an id, a pin or an overlay. */
function findClickedCountryId(event: MouseEvent<HTMLDivElement>): string | null {
  if (!(event.target instanceof Element)) return null;
  return event.target.closest("path[data-id]")?.getAttribute("data-id") ?? null;
}

export function WorldMap({
  label,
  countries,
  places = [],
  selectedPlaceKey,
  onPlaceClick,
  onCountryClick,
  hasGraticule = true,
  isFitted = false,
  fit = "contain",
  countryLabels,
  isZoomable = false,
  view,
  onViewChange,
  minZoom = DEFAULT_MIN_ZOOM,
  maxZoom = DEFAULT_MAX_ZOOM,
  zoomStep = DEFAULT_ZOOM_STEP,
  controls,
  children,
  className,
}: WorldMapProps) {
  const [hovered, setHovered] = useState<HoveredCountry | null>(null);
  const plannedPatternId = toPatternId(useId());
  const zoom = useZoomableView({ isZoomable, view, onViewChange, limits: { minZoom, maxZoom }, zoomStep });
  const onHoverMove =
    countryLabels === undefined
      ? undefined
      : (event: PointerEvent<HTMLDivElement>) => {
          const next = findHoveredCountry(event, countryLabels, zoom.view);
          setHovered((current) => (next === null && current === null ? current : next));
        };
  const onPointerMove =
    !isZoomable && onHoverMove === undefined
      ? undefined
      : (event: PointerEvent<HTMLDivElement>) => {
          onHoverMove?.(event);
          if (isZoomable) zoom.onPointerMove(event);
        };
  const hoveredLabel = hovered === null ? undefined : countryLabels?.[hovered.id];
  const transform = toMapTransform(zoom.view);
  // A fitted map that is not the whole screen lets a vertical swipe scroll the page until it is zoomed in.
  const touchAction = zoom.view.zoom > 1 || isFitted ? "none" : "pan-y";
  const stageStyle = isZoomable ? ({ transform: transform.stage, transformOrigin: "0 0", "--map-zoom": String(zoom.view.zoom) } as CSSProperties) : undefined;
  return (
    <div
      data-slot="world-map"
      data-fitted={isFitted ? "" : undefined}
      data-zoomable={isZoomable ? "" : undefined}
      className={cn(isZoomable ? "overflow-hidden" : "overflow-x-auto overscroll-x-contain", isFitted && FITTED_BOX_LOOK, className)}
    >
      <div
        ref={zoom.viewportRef}
        className={cn("relative", !isZoomable && "min-w-map-min", isFitted && FITTED_MAP_LOOK[isZoomable ? "contain" : fit], isZoomable && ZOOMABLE_VIEWPORT_LOOK)}
        role={isZoomable ? "group" : undefined}
        aria-label={isZoomable ? label : undefined}
        tabIndex={isZoomable ? 0 : undefined}
        style={isZoomable ? { touchAction } : undefined}
        onPointerDown={isZoomable ? zoom.onPointerDown : undefined}
        onPointerMove={onPointerMove}
        onPointerUp={isZoomable ? zoom.onPointerEnd : undefined}
        onPointerCancel={isZoomable ? zoom.onPointerEnd : undefined}
        onClickCapture={isZoomable ? zoom.onClickCapture : undefined}
        onKeyDown={isZoomable ? zoom.onKeyDown : undefined}
        onPointerLeave={onHoverMove === undefined ? undefined : () => { setHovered(null); }}
        onClick={
          onCountryClick === undefined
            ? undefined
            : (event) => {
                const id = findClickedCountryId(event);
                if (id !== null) onCountryClick(id, event);
              }
        }
      >
        <svg
          viewBox={`0 0 ${String(WORLD_MAP_VIEWBOX.width)} ${String(WORLD_MAP_VIEWBOX.height)}`}
          role="img"
          aria-label={label}
          className={cn("block h-auto w-full bg-map-ocean", isZoomable && !zoom.isGesturing && ANIMATED_STAGE_LOOK)}
          style={stageStyle}
        >
          <PlannedPattern id={plannedPatternId} />
          {hasGraticule ? <path d={WORLD_GRATICULE_PATH} className={cn("fill-none stroke-foreground/7", GRATICULE_WIDTH)} /> : null}
          {sortByPaintOrder(countries).map(({ shape, status }) => {
            return (
              <path
                key={`${shape.id ?? "none"}-${shape.name}`}
                d={shape.d}
                data-id={shape.id ?? undefined}
                data-status={status}
                data-hovered={hovered !== null && shape.id === hovered.id ? "" : undefined}
                fill={status === "planned" ? `url(#${plannedPatternId})` : undefined}
                className={cn(
                  "transition-[filter] [stroke-linejoin:round] data-hovered:brightness-90",
                  COUNTRY_LOOK[status ?? "land"],
                  onCountryClick !== undefined && shape.id !== null && "cursor-pointer",
                )}
              />
            );
          })}
        </svg>
        {/* The layer lets the pointer through to the countries; its own children (pins, popovers) take it back. */}
        <div
          className={cn("pointer-events-none absolute *:pointer-events-auto", isZoomable ? !zoom.isGesturing && ANIMATED_OVERLAY_LOOK : "inset-0")}
          style={isZoomable ? transform.overlay : undefined}
        >
          {places.map((place) => {
            const position = projectToMapPercent(place.longitude, place.latitude);
            return (
              <MapPin
                key={place.key}
                x={position.x}
                y={position.y}
                label={place.label}
                status={place.status}
                tag={place.tag}
                isSelected={selectedPlaceKey === undefined ? undefined : selectedPlaceKey === place.key}
                onClick={onPlaceClick === undefined ? undefined : (event) => { onPlaceClick(place.key, event); }}
              />
            );
          })}
          {children}
          {hovered === null || hoveredLabel === undefined ? null : (
            <span
              aria-hidden="true"
              data-slot="world-map-country-tag"
              className="pointer-events-none! absolute z-30 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-tag bg-foreground px-2.5 py-1 text-label whitespace-nowrap text-background"
              style={{ left: `${String(hovered.x)}%`, top: `${String(hovered.y)}%` }}
            >
              {hoveredLabel}
            </span>
          )}
        </div>
        {controls === undefined ? null : <div data-slot="world-map-controls" className={CONTROLS_LOOK}>{controls}</div>}
      </div>
    </div>
  );
}
