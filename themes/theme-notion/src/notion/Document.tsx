"use client";

import { CircleCheck, File as FileIcon, FileImage, FileText, LoaderCircle, Minus, Plus, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { en } from "../messages/en.js";
import { cn } from "../lib/utils.js";
import { Button } from "../ui/button.js";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog.js";

import { getDocumentKind, type DocumentKind } from "./document-kind.js";
import { useDocumentGestures } from "./document-gestures.js";
import { clampDocumentZoom, getNextZoomStep, getScrollForFocus, type ZoomFocus } from "./document-zoom.js";
import { formatFileSize } from "./format-file-size.js";
import { ICON_STROKE_WIDTH } from "./icon-stroke.js";
import { loadPdfjsEngine, type PdfDocumentHandle, type PdfEngine } from "./pdf-engine.js";
import { Status } from "./Status.js";

/** What the viewer shows: the bytes at hand (a kept copy, offline) or a URL it fetches. */
export type DocumentSource = { readonly blob: Blob } | { readonly url: string };

/** The texts of the document parts; `{count}`, `{number}` and `{percent}` are filled in. Built-in English: `notionMessages.en.document`. */
export interface DocumentMessages {
  readonly close: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly zoom: string;
  readonly pageCount: string;
  readonly pageCountOne: string;
  readonly page: string;
  readonly loading: string;
  readonly failed: string;
  readonly unsupported: string;
  readonly offline: string;
  /** Read by a screen reader before a row's title. */
  readonly open: string;
}

/** The app's wording for the document parts; each text left out keeps the built-in English one. */
export type DocumentMessagesOverride = Partial<DocumentMessages>;

function mergeMessages(override: DocumentMessagesOverride | undefined): DocumentMessages {
  return { ...en.document, ...override };
}

function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replaceAll(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/** The width a PDF page fits when the viewer cannot measure its area (a page rendered on the server, a test). */
const FALLBACK_WIDTH = 800;
/** The widest a page is drawn at 100 %: a printed page's width on a wide screen, so its lines stay readable. */
const MAX_FIT_WIDTH = 880;

/** Reads a URL's bytes as the signed-in user, the way the app's own page would. */
async function fetchDocument(url: string): Promise<Blob> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`DocumentViewer: fetching ${url} answered ${String(response.status)}`);
  return response.blob();
}

type Loaded =
  | { readonly state: "loading" }
  | { readonly state: "failed" }
  | { readonly state: "unsupported" }
  | { readonly state: "pdf"; readonly document: PdfDocumentHandle }
  | { readonly state: "image"; readonly url: string };

export interface DocumentViewerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The document's title, shown on top and as the dialog's name. */
  readonly title: string;
  /** The media type; it decides between PDF pages and an image. */
  readonly contentType: string;
  /** The bytes or the URL; nothing loads while it is `null`. */
  readonly source: DocumentSource | null;
  /** The PDF engine; pdf.js loaded on first use by default. */
  readonly loadPdfEngine?: () => Promise<PdfEngine>;
  /** Reads a URL source; `fetch` with the page's cookies by default. */
  readonly fetchFile?: (url: string) => Promise<Blob>;
  /** Something beside the zoom, e.g. a download link. */
  readonly actions?: ReactNode;
  readonly messages?: DocumentMessagesOverride;
  readonly className?: string;
}

// A document inside the page, on the whole screen: a PDF's pages drawn one under the other, or an image, with the
// title, the page count, zoom and a close button. It never opens a new browser window, which an installed phone app
// cannot come back from offline; with a `Blob` source it needs no network at all.
export function DocumentViewer({ open, onOpenChange, title, contentType, source, loadPdfEngine = loadPdfjsEngine, fetchFile = fetchDocument, actions, messages, className }: DocumentViewerProps) {
  const words = mergeMessages(messages);
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [zoom, setZoom] = useState(1);
  const kind = getDocumentKind(contentType);
  const areaRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ readonly focus: ZoomFocus; readonly scale: number } | null>(null);

  useEffect(() => {
    if (!open || source === null) return undefined;
    if (kind === "other") {
      setLoaded({ state: "unsupported" });
      return undefined;
    }
    let isCurrent = true;
    let release = (): void => undefined;
    setLoaded({ state: "loading" });
    setZoom(1);
    void (async () => {
      try {
        const blob = "blob" in source ? source.blob : await fetchFile(source.url);
        if (kind === "image") {
          const url = URL.createObjectURL(blob);
          release = () => URL.revokeObjectURL(url);
          if (isCurrent) setLoaded({ state: "image", url });
          else release();
          return;
        }
        const engine = await loadPdfEngine();
        const document = await engine.open(await blob.arrayBuffer());
        release = () => document.destroy();
        if (isCurrent) setLoaded({ state: "pdf", document });
        else release();
      } catch {
        if (isCurrent) setLoaded({ state: "failed" });
      }
    })();
    return () => {
      isCurrent = false;
      release();
    };
  }, [open, source, kind, loadPdfEngine, fetchFile]);

  const pageCount = loaded.state === "pdf" ? loaded.document.pageCount : null;
  const canZoom = loaded.state === "pdf" || loaded.state === "image";

  // Every zoom keeps one point of the document in place: the pinch's or the tap's, the middle of the area for a button.
  const changeZoom = useCallback(
    (next: number, focus?: ZoomFocus) => {
      const target = clampDocumentZoom(next);
      if (target === zoom) return;
      const area = areaRef.current;
      const view = focus?.view ?? { x: (area?.clientWidth ?? 0) / 2, y: (area?.clientHeight ?? 0) / 2 };
      const content = focus?.content ?? { x: (area?.scrollLeft ?? 0) + view.x, y: (area?.scrollTop ?? 0) + view.y };
      pendingFocus.current = { focus: { content, view }, scale: target / zoom };
      setZoom(target);
    },
    [zoom],
  );
  useDocumentGestures({ areaRef, contentRef, isEnabled: canZoom, zoom, onZoom: changeZoom });
  // After the content took its new size (the pages set theirs in their own layout effects, which run first): the live
  // pinch picture goes, and the kept point is scrolled back under the finger.
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    pendingFocus.current = null;
    const content = contentRef.current;
    if (content !== null) {
      content.style.transform = "";
      content.style.transformOrigin = "";
    }
    const area = areaRef.current;
    if (pending === null || area === null) return;
    const scroll = getScrollForFocus(pending.focus, pending.scale);
    area.scrollLeft = scroll.left;
    area.scrollTop = scroll.top;
  }, [zoom]);
  const zoomOutTo = getNextZoomStep(zoom, "out");
  const zoomInTo = getNextZoomStep(zoom, "in");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-slot="document-viewer"
        showCloseButton={false}
        className={cn(
          "top-0 left-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-background p-0 text-foreground sm:max-w-none",
          "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
          className,
        )}
      >
        <div data-slot="document-viewer-header" className="flex min-w-0 items-center gap-2 border-b border-border py-1 pr-2 pl-4">
          <div className="flex min-w-0 flex-1 flex-col">
            <DialogTitle className="truncate text-base leading-normal" title={title}>
              {title}
            </DialogTitle>
            <DialogDescription data-slot="document-viewer-pages" className="text-small">
              {pageCount === null ? "" : pageCount === 1 ? words.pageCountOne : fill(words.pageCount, { count: pageCount })}
            </DialogDescription>
          </div>
          {actions}
          {canZoom ? (
            <div data-slot="document-viewer-zoom" className="flex shrink-0 items-center gap-1">
              <Button type="button" variant="ghost" size="icon-touch" className="md:size-7" aria-label={words.zoomOut} title={words.zoomOut} disabled={zoomOutTo === null} onClick={() => { if (zoomOutTo !== null) changeZoom(zoomOutTo); }}>
                <Minus aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} />
              </Button>
              <span data-slot="document-viewer-zoom-level" aria-live="polite" className="w-12 text-center text-small text-muted-foreground tabular-nums">
                {fill(words.zoom, { percent: Math.round(zoom * 100) })}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-touch"
                className="md:size-7"
                aria-label={words.zoomIn}
                title={words.zoomIn}
                disabled={zoomInTo === null}
                onClick={() => {
                  if (zoomInTo !== null) changeZoom(zoomInTo);
                }}
              >
                <Plus aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} />
              </Button>
            </div>
          ) : null}
          {/* In the header, below the safe area, where the dialog's own corner button would sit under a phone's notch. */}
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon-touch" data-slot="document-viewer-close" aria-label={words.close} title={words.close} className="shrink-0">
              <X aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} />
            </Button>
          </DialogClose>
        </div>
        {/* Focusable, so the pages scroll with the keyboard too; touches are the viewer's own gestures (none). */}
        <div
          ref={areaRef}
          data-slot="document-viewer-body"
          role="region"
          aria-label={title}
          tabIndex={0}
          className={cn("min-h-0 flex-1 overflow-auto overscroll-contain bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset", canZoom && "touch-none select-none")}
        >
          <DocumentBody loaded={loaded} zoom={zoom} title={title} words={words} areaRef={areaRef} contentRef={contentRef} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface BodyProps {
  readonly loaded: Loaded;
  readonly zoom: number;
  readonly title: string;
  readonly words: DocumentMessages;
  readonly areaRef: RefObject<HTMLDivElement | null>;
  readonly contentRef: RefObject<HTMLDivElement | null>;
}

function DocumentBody({ loaded, zoom, title, words, areaRef, contentRef }: BodyProps) {
  if (loaded.state === "loading") {
    return (
      <p role="status" data-slot="document-viewer-loading" className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className="size-4 animate-spin" />
        {words.loading}
      </p>
    );
  }
  if (loaded.state === "failed" || loaded.state === "unsupported") {
    return (
      <p role="alert" data-slot="document-viewer-error" className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
        {loaded.state === "failed" ? words.failed : words.unsupported}
      </p>
    );
  }
  return (
    <ZoomContent areaRef={areaRef} contentRef={contentRef} maxFitWidth={loaded.state === "pdf" ? MAX_FIT_WIDTH : null}>
      {(fitWidth) =>
        loaded.state === "image" ? (
          // An object URL of the bytes at hand: nothing for an image optimizer to fetch.
          <img data-slot="document-viewer-image" src={loaded.url} alt={title} draggable={false} className="mx-auto h-auto max-w-none" style={{ width: `${String(Math.round(fitWidth * zoom))}px` }} />
        ) : (
          <PdfPages document={loaded.document} width={Math.round(fitWidth * zoom)} words={words} />
        )
      }
    </ZoomContent>
  );
}

/**
 * The zoomed content: at least as wide as the area and as wide as its widest page, each page centred with auto
 * margins, so a page wider than the screen scrolls to both of its edges (a centred flex item would overflow to the
 * left, out of reach). It measures the width a page fits at 100 %: the area's, inside the content's padding.
 */
function ZoomContent({ areaRef, contentRef, maxFitWidth, children }: { readonly areaRef: RefObject<HTMLDivElement | null>; readonly contentRef: RefObject<HTMLDivElement | null>; readonly maxFitWidth: number | null; readonly children: (fitWidth: number) => ReactNode }) {
  const [fitWidth, setFitWidth] = useState<number | null>(null);

  useEffect(() => {
    const area = areaRef.current;
    const content = contentRef.current;
    if (area === null || content === null) return undefined;
    // The area's width, not the content's: the content grows with the zoom.
    const measure = (): void => {
      const style = globalThis.getComputedStyle(content);
      const inner = area.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0);
      const width = inner > 0 ? inner : FALLBACK_WIDTH;
      setFitWidth(maxFitWidth === null ? width : Math.min(width, maxFitWidth));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [areaRef, contentRef, maxFitWidth]);

  return (
    <div ref={contentRef} data-slot="document-viewer-pages-area" className="flex w-max min-w-full flex-col gap-3 p-4">
      {fitWidth === null ? null : children(fitWidth)}
    </div>
  );
}

function PdfPages({ document, width, words }: { readonly document: PdfDocumentHandle; readonly width: number; readonly words: DocumentMessages }) {
  const pages = Array.from({ length: document.pageCount }, (_, index) => index + 1);
  return pages.map((pageNumber) => <PdfPage key={pageNumber} document={document} pageNumber={pageNumber} width={width} label={fill(words.page, { number: pageNumber, count: document.pageCount })} />);
}

function PdfPage({ document, pageNumber, width, label }: { readonly document: PdfDocumentHandle; readonly pageNumber: number; readonly width: number; readonly label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hasFailed, setHasFailed] = useState(false);

  // The new size at once, the drawn page stretched to it, so the viewer can keep a zoom's point in place before the
  // page is drawn again sharp.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    canvas.style.width = `${String(width)}px`;
    if (canvas.width > 0 && canvas.height > 0) canvas.style.height = `${String(Math.round((width * canvas.height) / canvas.width))}px`;
  }, [width]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    document.renderPage(pageNumber, canvas, width).then(
      () => setHasFailed(false),
      () => setHasFailed(true),
    );
  }, [document, pageNumber, width]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label}
      data-slot="document-viewer-page"
      data-page={pageNumber}
      data-failed={hasFailed || undefined}
      className="mx-auto max-w-none bg-background shadow-dialog"
    />
  );
}

const KIND_ICONS: Readonly<Record<DocumentKind, LucideIcon>> = { pdf: FileText, image: FileImage, other: FileIcon };

export interface DocumentListProps {
  /** The list's accessible name, e.g. "Documents". */
  readonly label: string;
  /** `DocumentRow` rows. */
  readonly children: ReactNode;
  readonly className?: string;
}

// The documents of an entry, one `DocumentRow` per row.
export function DocumentList({ label, children, className }: DocumentListProps) {
  return (
    <ul aria-label={label} data-slot="document-list" className={cn("flex flex-col gap-1", className)}>
      {children}
    </ul>
  );
}

export interface DocumentRowProps {
  readonly title: string;
  readonly contentType: string;
  /** In bytes. */
  readonly size: number;
  /** Whether a copy is kept on the device; draws the "available offline" mark. */
  readonly isOffline?: boolean;
  /** Opens the document, e.g. in `DocumentViewer`. */
  readonly onOpen: () => void;
  /**
   * What else the app says about the document, e.g. "Confirmation · from e-mail · added 18 Nov": shown after the size
   * in the row's wrapping line, so on a narrow row it moves under the title instead of pushing the actions out (#1349).
   */
  readonly details?: ReactNode;
  /** Buttons after the row, e.g. a menu to rename or remove; they never shrink, so keep facts in `details`. */
  readonly actions?: ReactNode;
  /** Formats the size, e.g. "de" writes "1,5 kB". */
  readonly locale?: string;
  readonly messages?: DocumentMessagesOverride;
  readonly className?: string;
}

// One document: an icon by its type, the title as a touch-sized button that opens it, its size, and a mark when a copy
// is kept on the device, then the app's details; its buttons after it.
export function DocumentRow({ title, contentType, size, isOffline = false, onOpen, details, actions, locale = "en", messages, className }: DocumentRowProps) {
  const words = mergeMessages(messages);
  const kind = getDocumentKind(contentType);
  const Icon = KIND_ICONS[kind];
  return (
    <li data-slot="document-row" data-kind={kind} data-offline={isOffline || undefined} className={cn("flex min-w-0 items-center gap-2 rounded-md px-2 py-1", className)}>
      <Icon aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className="size-4 shrink-0 text-muted-foreground" />
      <button
        type="button"
        data-slot="document-row-open"
        onClick={onOpen}
        className="flex min-h-touch-target min-w-0 flex-1 flex-wrap items-center gap-x-2 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-7"
      >
        {/* Read before the title, so the button's name is what it does and still holds every visible word. */}
        <span className="sr-only">{words.open} </span>
        <span data-slot="document-row-title" title={title} className="min-w-0 truncate text-sm font-medium">
          {title}
        </span>
        <span data-slot="document-row-size" className="shrink-0 text-small text-muted-foreground tabular-nums">
          {formatFileSize(size, locale)}
        </span>
        {isOffline ? (
          <Status color="green" icon={CircleCheck} className="shrink-0 text-small">
            {words.offline}
          </Status>
        ) : null}
        {details === undefined || details === null || details === "" ? null : (
          <span data-slot="document-row-details" className="min-w-0 text-small text-muted-foreground">
            {details}
          </span>
        )}
      </button>
      {actions === undefined ? null : <div data-slot="document-row-actions" className="flex shrink-0 items-center gap-1">{actions}</div>}
    </li>
  );
}
