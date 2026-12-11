// Plain zoom helpers of `DocumentViewer`'s touch gestures, kept outside the client module so Server Components can
// use them: the zoom range and steps, a pinch's zoom, and the scroll and the live transform that keep a point in place.
import { DOCUMENT_ZOOM_STEPS } from "./document-kind.js";

/** Zooms closer than this count as the same. */
export const DOCUMENT_ZOOM_EPSILON = 0.001;

/** The smallest and the largest zoom, as a share of the fitted width. */
export const DOCUMENT_MIN_ZOOM = DOCUMENT_ZOOM_STEPS[0] ?? 0.5;
export const DOCUMENT_MAX_ZOOM = DOCUMENT_ZOOM_STEPS.at(-1) ?? 3;
/** The zoom a double tap on the fitted document goes to. */
export const DOCUMENT_DOUBLE_TAP_ZOOM = 2;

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
  if (direction === "in") return DOCUMENT_ZOOM_STEPS.find((step) => step > zoom + DOCUMENT_ZOOM_EPSILON) ?? null;
  return DOCUMENT_ZOOM_STEPS.findLast((step) => step < zoom - DOCUMENT_ZOOM_EPSILON) ?? null;
}

/** The zoom a double tap goes to: back to the fitted width from any other zoom, else `DOCUMENT_DOUBLE_TAP_ZOOM`. */
export function getDoubleTapZoom(zoom: number): number {
  return Math.abs(zoom - 1) > DOCUMENT_ZOOM_EPSILON ? 1 : DOCUMENT_DOUBLE_TAP_ZOOM;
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
