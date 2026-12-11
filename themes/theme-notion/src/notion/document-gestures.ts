"use client";

// Touch gestures of `DocumentViewer`'s scroll area, like a phone's photo viewer: one finger drags the document in any
// direction (and glides on after a flick), two fingers pinch it larger or smaller around the point between them, and a
// double tap zooms in on the tapped point or back to the fitted width. The area takes every touch itself
// (`touch-action: none`), so the page under the viewer never zooms or scrolls instead; a mouse and the keyboard keep
// the browser's own scrolling.
import { useEffect, useRef, type RefObject } from "react";

import { DOCUMENT_ZOOM_EPSILON, getDoubleTapZoom, getPinchTransform, getPinchZoom, getScrollForFocus, type ViewPoint, type ZoomFocus } from "./document-zoom.js";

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
      if (Math.abs(pinch.zoom - pinch.startZoom) > DOCUMENT_ZOOM_EPSILON) {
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
