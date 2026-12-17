// @vitest-environment happy-dom
// DocumentViewer's touch gestures (#1739): one finger drags the document and glides on after a flick, two fingers
// pinch it larger or smaller around the point between them (live, then drawn again at the new zoom), a double tap
// zooms in or back to the fitted width, and the page under the viewer never zooms or scrolls instead.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { notionMessages } from "../../src/messages/index.js";
import { DocumentViewer } from "../../src/notion/Document.js";
import {
  clampDocumentZoom,
  DOCUMENT_DOUBLE_TAP_ZOOM,
  DOCUMENT_MAX_ZOOM,
  DOCUMENT_MIN_ZOOM,
  getDoubleTapZoom,
  getNextZoomStep,
  getPinchTransform,
  getPinchZoom,
  getScrollForFocus,
} from "../../src/notion/document-zoom.js";
import type { PdfEngine } from "../../src/notion/pdf-engine.js";
import { installDomShims } from "../gallery/dom.js";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const words = notionMessages.en.document;

describe("document zoom helpers (#1739)", () => {
  it("#1739 keeps a zoom inside 50 % to 300 %, and reads a broken number as the fitted width", () => {
    expect([DOCUMENT_MIN_ZOOM, DOCUMENT_MAX_ZOOM, DOCUMENT_DOUBLE_TAP_ZOOM]).toEqual([0.5, 3, 2]);
    expect([0.1, 0.5, 1.37, 3, 9, Number.NaN, Number.POSITIVE_INFINITY].map(clampDocumentZoom)).toEqual([0.5, 0.5, 1.37, 3, 3, 1, 1]);
  });

  it("#1739 steps a button zoom from a step or from a pinched zoom between steps, and stops at both ends", () => {
    expect([getNextZoomStep(1, "in"), getNextZoomStep(1, "out")]).toEqual([1.25, 0.75]);
    expect([getNextZoomStep(1.6, "in"), getNextZoomStep(1.6, "out")]).toEqual([2, 1.5]);
    expect([getNextZoomStep(1.0004, "in"), getNextZoomStep(1.0004, "out")]).toEqual([1.25, 0.75]);
    expect([getNextZoomStep(3, "in"), getNextZoomStep(0.5, "out")]).toEqual([null, null]);
  });

  it("#1739 double tap zooms the fitted width to 200 % and any other zoom back to it", () => {
    expect([1, 2, 0.5, 2.7, 1.0004].map(getDoubleTapZoom)).toEqual([2, 1, 1, 1, 2]);
  });

  it("#1739 scales the zoom by how far the fingers moved apart, within the range", () => {
    expect(getPinchZoom({ startZoom: 1, startDistance: 100, distance: 200 })).toBe(2);
    expect(getPinchZoom({ startZoom: 1.5, startDistance: 100, distance: 50 })).toBe(0.75);
    expect(getPinchZoom({ startZoom: 2, startDistance: 100, distance: 1000 })).toBe(3);
    expect(getPinchZoom({ startZoom: 1, startDistance: 100, distance: 10 })).toBe(0.5);
    expect([getPinchZoom({ startZoom: 1.25, startDistance: 0, distance: 50 }), getPinchZoom({ startZoom: 1.25, startDistance: 50, distance: 0 })]).toEqual([1.25, 1.25]);
  });

  it("#1739 scrolls the kept point back under the finger, never before the start", () => {
    const focus = { content: { x: 300, y: 500 }, view: { x: 100, y: 200 } };
    expect(getScrollForFocus(focus, 2)).toEqual({ left: 500, top: 800 });
    expect(getScrollForFocus(focus, 1)).toEqual({ left: 200, top: 300 });
    expect(getScrollForFocus(focus, 0.25)).toEqual({ left: 0, top: 0 });
  });

  it("#1739 draws the live pinch with the kept point under the fingers", () => {
    const focus = { content: { x: 300, y: 500 }, view: { x: 100, y: 200 } };
    expect(getPinchTransform(focus, 2, { x: 200, y: 300 })).toBe("translate(-300px, -500px) scale(2)");
    // Scale 1 with the fingers where they started: no movement at all.
    expect(getPinchTransform(focus, 1, { x: 200, y: 300 })).toBe("translate(0px, 0px) scale(1)");
  });
});

interface Recorder extends PdfEngine {
  readonly widths: number[];
}

function createEngine(): Recorder {
  const engine: Recorder = {
    widths: [],
    open() {
      return Promise.resolve({
        pageCount: 1,
        renderPage(_page, _canvas, width) {
          engine.widths.push(width);
          return Promise.resolve();
        },
        destroy: () => undefined,
      });
    },
  };
  return engine;
}

async function openViewer() {
  const engine = createEngine();
  render(
    <DocumentViewer
      open
      onOpenChange={() => undefined}
      title="Fictional booking.pdf"
      contentType="application/pdf"
      source={{ blob: new Blob(["%PDF-1.7 fictional"], { type: "application/pdf" }) }}
      loadPdfEngine={() => Promise.resolve(engine)}
    />,
  );
  await waitFor(() => expect(document.querySelector('[data-slot="document-viewer-page"]')).not.toBeNull());
  // The page element exists before its first draw; the tests read the fitted width from that draw.
  await waitFor(() => expect(engine.widths.length).toBeGreaterThan(0));
  const area = document.querySelector<HTMLElement>('[data-slot="document-viewer-body"]');
  const content = document.querySelector<HTMLElement>('[data-slot="document-viewer-pages-area"]');
  if (area === null || content === null) throw new Error("the viewer has no body");
  return { area, content, engine };
}

function readLevel(): string | null | undefined {
  return document.querySelector('[data-slot="document-viewer-zoom-level"]')?.textContent;
}

type Point = readonly [number, number];

function touches(points: readonly Point[]) {
  return points.map(([clientX, clientY], identifier) => ({ identifier, clientX, clientY }));
}

/** Fires a touch event and answers whether the viewer refused the browser's own handling of it. */
function touch(target: HTMLElement, type: "touchStart" | "touchMove" | "touchEnd", points: readonly Point[]): boolean {
  // A plain event carrying `touches`: happy-dom's TouchEvent cannot be built with touch points.
  const event = new Event(type.toLowerCase(), { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", { value: touches(points) });
  act(() => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

function setScroll(area: HTMLElement, left: number, top: number): void {
  area.scrollLeft = left;
  area.scrollTop = top;
}

/** A clock the gestures read (`performance.now`), moved by hand. */
function stubClock(): { advance: (ms: number) => void } {
  let time = 1000;
  vi.spyOn(globalThis.performance, "now").mockImplementation(() => time);
  return {
    advance(ms) {
      time += ms;
    },
  };
}

describe("DocumentViewer touch gestures (#1739)", () => {
  it("#1739 takes every touch of a shown document itself, so the page never zooms or scrolls under it", async () => {
    const { area } = await openViewer();
    expect(area.className.split(" ")).toEqual(expect.arrayContaining(["touch-none", "select-none", "overscroll-contain", "overflow-auto"]));
    expect(touch(area, "touchStart", [[10, 10], [60, 10]])).toBe(true);
    expect(touch(area, "touchMove", [[5, 10], [70, 10]])).toBe(true);
    const gesture = new Event("gesturestart", { cancelable: true });
    area.dispatchEvent(gesture);
    expect(gesture.defaultPrevented).toBe(true);
  });

  it("#1739 leaves touches to the browser when there is nothing to zoom (a broken file)", async () => {
    const broken: PdfEngine = { open: () => Promise.reject(new Error("Invalid PDF structure")) };
    render(<DocumentViewer open onOpenChange={() => undefined} title="Broken.pdf" contentType="application/pdf" source={{ blob: new Blob(["x"]) }} loadPdfEngine={() => Promise.resolve(broken)} />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(words.failed));
    const area = document.querySelector<HTMLElement>('[data-slot="document-viewer-body"]');
    if (area === null) throw new Error("the viewer has no body");
    expect(area.className.split(" ")).not.toContain("touch-none");
    expect(touch(area, "touchStart", [[10, 10]])).toBe(false);
  });

  it("#1739 drags the document with one finger in both directions, scrolling the area by the finger's move", async () => {
    stubClock();
    const { area } = await openViewer();
    setScroll(area, 100, 200);
    touch(area, "touchStart", [[150, 300]]);
    touch(area, "touchMove", [[140, 280]]);
    touch(area, "touchMove", [[120, 250]]);
    expect([area.scrollLeft, area.scrollTop]).toEqual([130, 250]);
    touch(area, "touchMove", [[170, 330]]);
    expect([area.scrollLeft, area.scrollTop]).toEqual([80, 170]);
    touch(area, "touchEnd", []);
    expect(readLevel()).toBe("100%");
  });

  it("#1739 glides on after a flick, slowing down until it stops, and a new touch stops the glide", async () => {
    const clock = stubClock();
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
    const cancelled = vi.spyOn(globalThis, "cancelAnimationFrame").mockImplementation(() => undefined);
    const { area } = await openViewer();
    setScroll(area, 0, 1000);
    touch(area, "touchStart", [[100, 400]]);
    clock.advance(16);
    touch(area, "touchMove", [[100, 380]]);
    clock.advance(16);
    touch(area, "touchMove", [[100, 360]]);
    touch(area, "touchEnd", []);
    expect(area.scrollTop).toBe(1040);
    // 40 px in 32 ms upwards: the document keeps moving the same way, each frame less.
    const moves: number[] = [];
    for (let frame = 0; frame < 3; frame += 1) {
      const callback = frames.shift();
      if (callback === undefined) break;
      const before = area.scrollTop;
      clock.advance(16);
      act(() => callback(0));
      moves.push(area.scrollTop - before);
    }
    expect(moves).toHaveLength(3);
    expect(moves.every((move) => move > 0)).toBe(true);
    expect(moves[0] ?? 0).toBeGreaterThan(moves[2] ?? 0);
    touch(area, "touchStart", [[100, 360]]);
    expect(cancelled).toHaveBeenCalled();
  });

  it("#1739 a slow drag that ends still does not glide", async () => {
    const clock = stubClock();
    const frame = vi.spyOn(globalThis, "requestAnimationFrame");
    const { area } = await openViewer();
    setScroll(area, 0, 500);
    touch(area, "touchStart", [[100, 400]]);
    clock.advance(16);
    touch(area, "touchMove", [[100, 380]]);
    clock.advance(400);
    touch(area, "touchEnd", []);
    expect(frame).not.toHaveBeenCalled();
    expect(area.scrollTop).toBe(520);
  });

  it("#1739 pinches out live around the point between the fingers, then draws the page again at the new zoom", async () => {
    stubClock();
    const { area, content, engine } = await openViewer();
    const fitted = engine.widths[0] ?? 0;
    setScroll(area, 0, 0);
    touch(area, "touchStart", [[100, 200], [200, 200]]);
    touch(area, "touchMove", [[50, 200], [250, 200]]);
    // Live: the content scaled twice around (150, 200), nothing drawn again yet.
    expect([content.style.transform, content.style.transformOrigin, readLevel(), engine.widths.length]).toEqual(["translate(-150px, -200px) scale(2)", "0 0", "100%", 1]);
    touch(area, "touchEnd", [[250, 200]]);
    touch(area, "touchEnd", []);
    await waitFor(() => expect(engine.widths.at(-1)).toBe(Math.round(fitted * 2)));
    expect([readLevel(), content.style.transform]).toEqual(["200%", ""]);
    // The point under the fingers (150, 200) stays there: it is now at (300, 400) in the content.
    expect([area.scrollLeft, area.scrollTop]).toEqual([150, 200]);
  });

  it("#1739 pinches in down to 50 % and out up to 300 %, never past them", async () => {
    const { area } = await openViewer();
    touch(area, "touchStart", [[100, 100], [300, 100]]);
    touch(area, "touchMove", [[190, 100], [210, 100]]);
    touch(area, "touchEnd", []);
    expect(readLevel()).toBe("50%");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: words.zoomOut }).disabled).toBe(true);
    touch(area, "touchStart", [[190, 100], [210, 100]]);
    touch(area, "touchMove", [[0, 100], [1000, 100]]);
    touch(area, "touchEnd", []);
    expect(readLevel()).toBe("300%");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: words.zoomIn }).disabled).toBe(true);
  });

  it("#1739 a two-finger move without a pinch only moves the document, and the zoom stays", async () => {
    const { area, content, engine } = await openViewer();
    setScroll(area, 300, 300);
    touch(area, "touchStart", [[100, 100], [200, 100]]);
    touch(area, "touchMove", [[80, 60], [180, 60]]);
    touch(area, "touchEnd", []);
    expect([readLevel(), content.style.transform, area.scrollLeft, area.scrollTop, engine.widths.length]).toEqual(["100%", "", 320, 340, 1]);
  });

  it("#1739 lifting one finger of a pinch ends it and drags on with the other", async () => {
    const { area } = await openViewer();
    setScroll(area, 0, 0);
    touch(area, "touchStart", [[100, 100], [200, 100]]);
    touch(area, "touchMove", [[50, 100], [250, 100]]);
    touch(area, "touchEnd", [[250, 100]]);
    expect(readLevel()).toBe("200%");
    const left = area.scrollLeft;
    touch(area, "touchMove", [[230, 100]]);
    expect(area.scrollLeft).toBe(left + 20);
  });

  it("#1739 a double tap zooms in to 200 % on the tapped point, and the next one back to the fitted width", async () => {
    const clock = stubClock();
    const { area, engine } = await openViewer();
    const fitted = engine.widths[0] ?? 0;
    setScroll(area, 0, 0);
    for (let tap = 0; tap < 2; tap += 1) {
      touch(area, "touchStart", [[120, 80]]);
      clock.advance(50);
      touch(area, "touchEnd", []);
      clock.advance(100);
    }
    expect(readLevel()).toBe("200%");
    await waitFor(() => expect(engine.widths.at(-1)).toBe(Math.round(fitted * 2)));
    expect([area.scrollLeft, area.scrollTop]).toEqual([120, 80]);
    for (let tap = 0; tap < 2; tap += 1) {
      touch(area, "touchStart", [[120, 80]]);
      clock.advance(50);
      touch(area, "touchEnd", []);
      clock.advance(100);
    }
    expect(readLevel()).toBe("100%");
  });

  it("#1739 two taps too slow, too far apart, or a tap held too long are no double tap", async () => {
    const clock = stubClock();
    const { area } = await openViewer();
    const tap = (point: Point, hold = 50): void => {
      touch(area, "touchStart", [point]);
      clock.advance(hold);
      touch(area, "touchEnd", []);
    };
    tap([100, 100]);
    clock.advance(400);
    tap([100, 100]);
    expect(readLevel()).toBe("100%");
    clock.advance(400);
    tap([100, 100]);
    clock.advance(50);
    tap([200, 100]);
    expect(readLevel()).toBe("100%");
    clock.advance(400);
    tap([100, 100], 400);
    clock.advance(50);
    tap([100, 100], 400);
    expect(readLevel()).toBe("100%");
  });

  it("#1739 a drag between two taps is no double tap", async () => {
    const clock = stubClock();
    const { area } = await openViewer();
    touch(area, "touchStart", [[100, 100]]);
    clock.advance(50);
    touch(area, "touchEnd", []);
    touch(area, "touchStart", [[100, 100]]);
    touch(area, "touchMove", [[100, 160]]);
    clock.advance(50);
    touch(area, "touchEnd", []);
    expect(readLevel()).toBe("100%");
  });

  it("#1739 the buttons step on from a pinched zoom to the next step either way", async () => {
    const { area } = await openViewer();
    touch(area, "touchStart", [[100, 100], [200, 100]]);
    touch(area, "touchMove", [[70, 100], [230, 100]]);
    touch(area, "touchEnd", []);
    expect(readLevel()).toBe("160%");
    fireEvent.click(screen.getByRole("button", { name: words.zoomIn }));
    expect(readLevel()).toBe("200%");
    touch(area, "touchStart", [[100, 100], [200, 100]]);
    touch(area, "touchMove", [[110, 100], [190, 100]]);
    touch(area, "touchEnd", []);
    expect(readLevel()).toBe("160%");
    fireEvent.click(screen.getByRole("button", { name: words.zoomOut }));
    expect(readLevel()).toBe("150%");
  });

  it("#1739 pinches an image too, its width following the zoom", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fictional-image");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    render(<DocumentViewer open onOpenChange={() => undefined} title="Pass.png" contentType="image/png" source={{ blob: new Blob(["png"], { type: "image/png" }) }} />);
    await waitFor(() => expect(document.querySelector('[data-slot="document-viewer-image"]')).not.toBeNull());
    const area = document.querySelector<HTMLElement>('[data-slot="document-viewer-body"]');
    if (area === null) throw new Error("the viewer has no body");
    touch(area, "touchStart", [[100, 100], [200, 100]]);
    touch(area, "touchMove", [[25, 100], [275, 100]]);
    touch(area, "touchEnd", []);
    expect([readLevel(), document.querySelector<HTMLImageElement>('[data-slot="document-viewer-image"]')?.style.width]).toEqual(["250%", "2000px"]);
  });

  it("#1739 opening another document starts at the fitted width again", async () => {
    const engine = createEngine();
    const props = { open: true, onOpenChange: () => undefined, title: "A.pdf", contentType: "application/pdf", loadPdfEngine: () => Promise.resolve(engine) } as const;
    const view = render(<DocumentViewer {...props} source={{ blob: new Blob(["%PDF a"]) }} />);
    await waitFor(() => expect(document.querySelector('[data-slot="document-viewer-page"]')).not.toBeNull());
    const area = document.querySelector<HTMLElement>('[data-slot="document-viewer-body"]');
    if (area === null) throw new Error("the viewer has no body");
    touch(area, "touchStart", [[100, 100], [200, 100]]);
    touch(area, "touchMove", [[50, 100], [250, 100]]);
    touch(area, "touchEnd", []);
    expect(readLevel()).toBe("200%");
    view.rerender(<DocumentViewer {...props} title="B.pdf" source={{ blob: new Blob(["%PDF b"]) }} />);
    await waitFor(() => expect(readLevel()).toBe("100%"));
  });
});
