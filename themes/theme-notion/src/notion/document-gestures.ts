"use client";

// Touch gestures of `DocumentViewer`'s scroll area, like a phone's photo viewer: one finger drags the document in any
// direction (and glides on after a flick), two fingers pinch it larger or smaller around the point between them, and a
// double tap zooms in on the tapped point or back to the fitted width. The area takes every touch itself
// (`touch-action: none`), so the page under the viewer never zooms or scrolls instead; a mouse and the keyboard keep
// the browser's own scrolling.
import { useEffect, useRef, type RefObject } from "react";

import { DOCUMENT_ZOOM_STEPS } from "./document-kind.js";

/** The smallest and the largest zoom, as a share of the fitted width. */
export const DOCUMENT_MIN_ZOOM = DOCUMENT_ZOOM_STEPS[0] ?? 0.5;
export const DOCUMENT_MAX_ZOOM = DOCUMENT_ZOOM_STEPS.at(-1) ?? 3;
/** The zoom a double tap on the fitted document goes to. */
export const DOCUMENT_DOUBLE_TAP_ZOOM = 2;

/** Two taps at most this far apart in time (ms) and space (px) are a double tap. */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 30;
/** A touch that moves less than this (px) and lifts within `TAP_MS` is a tap, not a drag. */
const TAP_SLOP = 10;
const TAP_MS = 250;
/** A flick glides on, slowing by this share each 16 ms frame, until it is slower than `GLIDE_STOP` px/ms. */
const GLIDE_FRICTION = 0.95;
const GLIDE_STOP = 0.02;
/** Only the last this many ms of a drag count for the flick's speed. */
const VELOCITY_WINDOW_MS = 100;
/** Zooms closer than this count as the same. */
const ZOOM_EPSILON = 0.001;

/** A point in the area's own box (CSS px from its top left corner). */
export interface ViewPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Where a zoom keeps its fixed point: `content` is the spot of the content (CSS px from the content's top left at the
 * old zoom) that ends up under `view`, a point in the area's box.
 */
export interface ZoomFocus {
  readonly content: ViewPoint;
  readonly view: ViewPoint;
}

/** A zoom kept inside the viewer's range. */
export function clampDocumentZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(DOCUMENT_MAX_ZOOM, Math.max(DOCUMENT_MIN_ZOOM, zoom));
}

/** The zoom step after `zoom` in `direction` (a pinched zoom between two steps goes to the nearer step that way), or `null` at the end. */
export function getNextZoomStep(zoom: number, direction: "in" | "out"): number | null {
  if (direction === "in") return DOCUMENT_ZOOM_STEPS.find((step) => step > zoom + ZOOM_EPSILON) ?? null;
  return DOCUMENT_ZOOM_STEPS.findLast((step) => step < zoom - ZOOM_EPSILON) ?? null;
}

/** The zoom a double tap goes to: back to the fitted width from any other zoom, else `DOCUMENT_DOUBLE_TAP_ZOOM`. */
export function getDoubleTapZoom(zoom: number): number {
  return Math.abs(zoom - 1) > ZOOM_EPSILON ? 1 : DOCUMENT_DOUBLE_TAP_ZOOM;
}

/** The zoom a pinch reaches: the zoom it started at, scaled by how far the fingers moved apart, within the range. */
export function getPinchZoom(options: { readonly startZoom: number; readonly startDistance: number; readonly distance: number }): number {
  const { startZoom, startDistance, distance } = options;
  if (startDistance <= 0 || distance <= 0) return clampDocumentZoom(startZoom);
  return clampDocumentZoom(startZoom * (distance / startDistance));
}

/** The scroll offsets that put `focus.content` (at the old zoom) under `focus.view` after the content grew by `scale`. */
export function getScrollForFocus(focus: ZoomFocus, scale: number): { readonly left: number; readonly top: number } {
  return {
    left: Math.max(0, focus.content.x * scale - focus.view.x),
    top: Math.max(0, focus.content.y * scale - focus.view.y),
  };
}

/**
 * The CSS transform that shows the content `scale` times larger with `focus.content` under `focus.view`, while the
 * area keeps scrolling at `scroll` (the live picture of a pinch, before the pages are drawn again at the new zoom).
 */
export function getPinchTransform(focus: ZoomFocus, scale: number, scroll: ViewPoint): string {
  const x = focus.view.x + scroll.x - focus.content.x * scale;
  const y = focus.view.y + scroll.y - focus.content.y * scale;
  return `translate(${String(x)}px, ${String(y)}px) scale(${String(scale)})`;
}

export interface DocumentGesturesOptions {
  /** The scroll area. */
  readonly areaRef: RefObject<HTMLElement | null>;
  /** The content inside it, scaled live while a pinch lasts. */
  readonly contentRef: RefObject<HTMLElement | null>;
  /** Whether there is something to zoom (a PDF or an image is shown). */
  readonly isEnabled: boolean;
  readonly zoom: number;
  /** Sets the zoom so that `focus` stays in place; called once a pinch or a double tap ends. */
  readonly onZoom: (zoom: number, focus: ZoomFocus) => void;
}

interface TouchPoint {
  readonly x: number;
  readonly y: number;
}

type Gesture =
  | { readonly kind: "none" }
  | { readonly kind: "drag"; last: TouchPoint; readonly start: TouchPoint; readonly startedAt: number; samples: { x: number; y: number; t: number }[] }
  | {
      readonly kind: "pinch";
      readonly startZoom: number;
      readonly startDistance: number;
      readonly content: ViewPoint;
      readonly scroll: ViewPoint;
      zoom: number;
      view: ViewPoint;
    };

function readTouches(event: TouchEvent, area: HTMLElement): TouchPoint[] {
  const box = area.getBoundingClientRect();
  return Array.from({ length: event.touches.length }, (_, index) => event.touches[index]).flatMap((touch) => (touch === undefined || touch === null ? [] : [{ x: touch.clientX - box.left, y: touch.clientY - box.top }]));
}

function getDistance(first: TouchPoint, second: TouchPoint): number {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function getMidpoint(first: TouchPoint, second: TouchPoint): ViewPoint {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

function now(): number {
  return globalThis.performance.now();
}

/** Wires the gestures onto the area while `isEnabled`; see the module comment. */
export function useDocumentGestures({ areaRef, contentRef, isEnabled, zoom, onZoom }: DocumentGesturesOptions): void {
  const zoomRef = useRef(zoom);
  const onZoomRef = useRef(onZoom);
  useEffect(() => {
    zoomRef.current = zoom;
    onZoomRef.current = onZoom;
  });

  useEffect(() => {
    const area = areaRef.current;
    if (!isEnabled || area === null) return undefined;
    let gesture: Gesture = { kind: "none" };
    let lastTap: { readonly point: TouchPoint; readonly at: number } | null = null;
    let glideFrame: number | null = null;

    const stopGlide = (): void => {
      if (glideFrame !== null) globalThis.cancelAnimationFrame(glideFrame);
      glideFrame = null;
    };
    const glide = (velocity: ViewPoint): void => {
      let speed = velocity;
      let last = now();
      const step = (): void => {
        const time = now();
        const elapsed = Math.max(1, time - last);
        last = time;
        area.scrollLeft -= speed.x * elapsed;
        area.scrollTop -= speed.y * elapsed;
        const decay = GLIDE_FRICTION ** (elapsed / 16);
        speed = { x: speed.x * decay, y: speed.y * decay };
        glideFrame = Math.hypot(speed.x, speed.y) < GLIDE_STOP ? null : globalThis.requestAnimationFrame(step);
      };
      if (Math.hypot(velocity.x, velocity.y) >= GLIDE_STOP) glideFrame = globalThis.requestAnimationFrame(step);
    };
    const startPinch = (first: TouchPoint, second: TouchPoint): void => {
      const view = getMidpoint(first, second);
      const scroll = { x: area.scrollLeft, y: area.scrollTop };
      gesture = {
        kind: "pinch",
        startZoom: zoomRef.current,
        startDistance: getDistance(first, second),
        content: { x: scroll.x + view.x, y: scroll.y + view.y },
        scroll,
        zoom: zoomRef.current,
        view,
      };
    };
    const startDrag = (point: TouchPoint): void => {
      gesture = { kind: "drag", start: point, last: point, startedAt: now(), samples: [{ ...point, t: now() }] };
    };
    const endPinch = (pinch: Extract<Gesture, { kind: "pinch" }>): void => {
      const content = contentRef.current;
      if (content !== null) {
        content.style.transform = "";
        content.style.transformOrigin = "";
      }
      const focus = { content: pinch.content, view: pinch.view };
      if (Math.abs(pinch.zoom - pinch.startZoom) > ZOOM_EPSILON) {
        onZoomRef.current(pinch.zoom, focus);
        return;
      }
      // Two fingers that only moved the document: scroll it there.
      const scroll = getScrollForFocus(focus, 1);
      area.scrollLeft = scroll.left;
      area.scrollTop = scroll.top;
    };

    const onTouchStart = (event: TouchEvent): void => {
      stopGlide();
      const points = readTouches(event, area);
      if (event.cancelable) event.preventDefault();
      if (gesture.kind === "pinch") return;
      const [first, second] = points;
      if (first !== undefined && second !== undefined) startPinch(first, second);
      else if (first !== undefined) startDrag(first);
    };
    const onTouchMove = (event: TouchEvent): void => {
      if (event.cancelable) event.preventDefault();
      const [first, second] = readTouches(event, area);
      if (gesture.kind === "pinch") {
        if (first === undefined || second === undefined) return;
        const distance = getDistance(first, second);
        gesture.zoom = getPinchZoom({ startZoom: gesture.startZoom, startDistance: gesture.startDistance, distance });
        gesture.view = getMidpoint(first, second);
        const content = contentRef.current;
        if (content !== null) {
          content.style.transformOrigin = "0 0";
          content.style.transform = getPinchTransform({ content: gesture.content, view: gesture.view }, gesture.zoom / gesture.startZoom, gesture.scroll);
        }
        return;
      }
      if (gesture.kind !== "drag" || first === undefined) return;
      area.scrollLeft -= first.x - gesture.last.x;
      area.scrollTop -= first.y - gesture.last.y;
      gesture.last = first;
      const time = now();
      gesture.samples = [...gesture.samples.filter((sample) => time - sample.t <= VELOCITY_WINDOW_MS), { ...first, t: time }];
    };
    const onTouchEnd = (event: TouchEvent): void => {
      const remaining = readTouches(event, area);
      if (gesture.kind === "pinch") {
        if (remaining.length >= 2) return;
        endPinch(gesture);
        // A finger still down after a pinch drags on from where it is.
        const [first] = remaining;
        if (first === undefined) gesture = { kind: "none" };
        else startDrag(first);
        lastTap = null;
        return;
      }
      if (gesture.kind !== "drag") return;
      const drag = gesture;
      gesture = { kind: "none" };
      const time = now();
      const moved = getDistance(drag.start, drag.last);
      if (moved < TAP_SLOP && time - drag.startedAt <= TAP_MS) {
        const isDoubleTap = lastTap !== null && time - lastTap.at <= DOUBLE_TAP_MS && getDistance(lastTap.point, drag.last) <= DOUBLE_TAP_DISTANCE;
        if (isDoubleTap) {
          lastTap = null;
          const view = drag.last;
          onZoomRef.current(getDoubleTapZoom(zoomRef.current), { content: { x: area.scrollLeft + view.x, y: area.scrollTop + view.y }, view });
        } else {
          lastTap = { point: drag.last, at: time };
        }
        return;
      }
      lastTap = null;
      const recent = drag.samples.filter((sample) => time - sample.t <= VELOCITY_WINDOW_MS);
      const oldest = recent[0];
      const newest = recent.at(-1);
      if (oldest === undefined || newest === undefined || newest.t - oldest.t <= 0) return;
      const span = newest.t - oldest.t;
      glide({ x: (newest.x - oldest.x) / span, y: (newest.y - oldest.y) / span });
    };
    // Safari's own pinch events: refused, so the page never zooms under the viewer.
    const onGesture = (event: Event): void => {
      if (event.cancelable) event.preventDefault();
    };

    area.addEventListener("touchstart", onTouchStart, { passive: false });
    area.addEventListener("touchmove", onTouchMove, { passive: false });
    area.addEventListener("touchend", onTouchEnd);
    area.addEventListener("touchcancel", onTouchEnd);
    area.addEventListener("gesturestart", onGesture, { passive: false });
    area.addEventListener("gesturechange", onGesture, { passive: false });
    return () => {
      stopGlide();
      const content = contentRef.current;
      if (content !== null) content.style.transform = "";
      area.removeEventListener("touchstart", onTouchStart);
      area.removeEventListener("touchmove", onTouchMove);
      area.removeEventListener("touchend", onTouchEnd);
      area.removeEventListener("touchcancel", onTouchEnd);
      area.removeEventListener("gesturestart", onGesture);
      area.removeEventListener("gesturechange", onGesture);
    };
  }, [areaRef, contentRef, isEnabled]);
}
