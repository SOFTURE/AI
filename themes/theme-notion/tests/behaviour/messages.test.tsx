// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  AsidePanel,
  AsidePanelProvider,
  AsidePanelSidebarOpener,
  AsidePanelToggle,
  Board,
  Breadcrumb,
  BreadcrumbEllipsis,
  CommandDialog,
  CopyButton,
  DatePicker,
  DateTimePicker,
  DocumentRow,
  DocumentViewer,
  ExternalTextLink,
  FileInput,
  FilterChipAdd,
  HelpTooltip,
  StarRating,
  TableSortHead,
  type SortDirection,
  Dialog,
  DialogContent,
  DialogTitle,
  notionMessages,
  Sheet,
  SheetContent,
  SheetTitle,
  SidePanel,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  SidebarCollapseToggle,
  SortableHandle,
  SortableItem,
  SortableList,
  Spinner,
  Steps,
  type StepState,
  UploadField,
  UploadItem,
  UploadSummary,
  VideoPlayer,
  VoiceRecorder,
  type UploadFileItem,
  type UploadState,
  RowActionsMenu,
  TableViewSettings,
} from "../../src/index.js";
import { installDomShims } from "../gallery/dom.js";

beforeAll(installDomShims);
afterEach(cleanup);

/** How a message reaches the page: rendered with the app's text (or without it), and read back from the DOM. */
interface MessageCase {
  readonly render: (text: string | undefined) => ReactElement;
  readonly read: () => string | null | undefined;
}

const textOf = (selector: string) => () => document.querySelector(selector)?.textContent;
const attributeOf = (selector: string, name: string) => () => document.querySelector(selector)?.getAttribute(name);

// An `aria-label` given as undefined would still replace the default (props spread last), so it is left out instead.
function labelled(text: string | undefined): { "aria-label"?: string } {
  return text === undefined ? {} : { "aria-label": text };
}

const UPLOAD_ITEM: UploadFileItem = { id: "file", name: "{name}", size: 1000, state: "queued" };

const CASES: Readonly<Record<string, MessageCase>> = {
  ...Object.fromEntries(
    (
      [
        ["show", false, '[data-slot="aside-panel-toggle"]'],
        ["hide", true, '[data-slot="aside-panel-toggle"]'],
        ["showSidebar", true, '[data-slot="aside-panel-sidebar-opener"]'],
      ] as const
    ).map(([key, isOpen, selector]): [string, MessageCase] => [
      `asidePanel.${key}`,
      {
        render: (text) => (
          <AsidePanelProvider initialState={{ isOpen, width: "standard" }}>
            <AsidePanelToggle {...(key === "show" ? { showLabel: text } : { hideLabel: text })} />
            <AsidePanelSidebarOpener label={text} />
          </AsidePanelProvider>
        ),
        read: attributeOf(selector, "aria-label"),
      },
    ]),
  ),
  ...Object.fromEntries(
    (
      [
        ["widen", "standard"],
        ["narrow", "half"],
      ] as const
    ).map(([key, width]): [string, MessageCase] => [
      `asidePanel.${key}`,
      {
        render: (text) => (
          <AsidePanelProvider initialState={{ isOpen: true, width }}>
            <AsidePanel title="Map" {...(key === "widen" ? { widenLabel: text } : { narrowLabel: text })}>
              Body
            </AsidePanel>
          </AsidePanelProvider>
        ),
        read: attributeOf('[data-slot="aside-panel-header"] [data-slot="button"]', "aria-label"),
      },
    ]),
  ),
  "breadcrumb.label": { render: (text) => <Breadcrumb {...labelled(text)} />, read: attributeOf('[data-slot="breadcrumb"]', "aria-label") },
  "breadcrumb.more": { render: (text) => <BreadcrumbEllipsis label={text} />, read: textOf('[data-slot="breadcrumb-ellipsis"] .sr-only') },
  "copy.copy": {
    render: (text) => <CopyButton value="x" {...(text === undefined ? {} : { label: text })} />,
    read: textOf('[data-slot="copy-button"] span'),
  },
  "rowActions.more": {
    render: (text) => <RowActionsMenu actions={[]} {...(text === undefined ? {} : { label: text })} />,
    read: attributeOf('[data-slot="row-actions-menu-trigger"]', "aria-label"),
  },
  "dialog.close": {
    render: (text) => (
      <Dialog open>
        <DialogContent closeLabel={text} aria-describedby={undefined}>
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>
    ),
    read: textOf('[data-slot="dialog-close"] .sr-only'),
  },
  "sheet.close": {
    render: (text) => (
      <Sheet open>
        <SheetContent closeLabel={text} aria-describedby={undefined}>
          <SheetTitle>Title</SheetTitle>
        </SheetContent>
      </Sheet>
    ),
    read: textOf('[data-slot="sheet-content"] > button .sr-only'),
  },
  "sidePanel.close": {
    render: (text) => (
      <SidePanel id="panel" heading="Layers" layout="over" isOpen onClose={() => undefined} closeLabel={text}>
        Content
      </SidePanel>
    ),
    read: () => document.querySelector('[data-slot="side-panel"] button')?.getAttribute("aria-label") ?? document.querySelector('[data-slot="side-panel"] button')?.textContent,
  },
  "sidebar.toggle": {
    render: (text) => (
      <SidebarProvider>
        <SidebarTrigger label={text} />
        <SidebarRail label={text} />
      </SidebarProvider>
    ),
    read: () => {
      const trigger = textOf('[data-slot="sidebar-trigger"] .sr-only')();
      const rail = attributeOf('[data-slot="sidebar-rail"]', "aria-label")();
      return trigger === rail ? trigger : `${String(trigger)} / ${String(rail)}`;
    },
  },
  "sidebar.collapse": {
    render: (text) => (
      <SidebarProvider>
        <SidebarCollapseToggle collapseLabel={text} />
      </SidebarProvider>
    ),
    read: attributeOf('[data-slot="sidebar-collapse-toggle"]', "aria-label"),
  },
  "sidebar.expand": {
    render: (text) => (
      <SidebarProvider defaultOpen={false}>
        <SidebarCollapseToggle expandLabel={text} />
      </SidebarProvider>
    ),
    read: attributeOf('[data-slot="sidebar-collapse-toggle"]', "aria-label"),
  },
  "datePicker.placeholder": {
    render: (text) => <DatePicker messages={text === undefined ? undefined : { placeholder: text }} />,
    read: textOf('[data-slot="date-picker-value"]'),
  },
  "datePicker.placeholderDateTime": {
    render: (text) => <DateTimePicker messages={text === undefined ? undefined : { placeholderDateTime: text }} />,
    read: textOf('[data-slot="date-picker-value"]'),
  },
  ...Object.fromEntries(
    (
      [
        ["dialog", () => document.querySelector('[data-slot="popover-content"]')?.getAttribute("aria-label")],
        ["previousMonth", () => document.querySelectorAll('[data-slot="date-picker-calendar"] button')[0]?.getAttribute("aria-label")],
        ["nextMonth", () => document.querySelectorAll('[data-slot="date-picker-calendar"] button')[1]?.getAttribute("aria-label")],
        ["time", () => document.querySelector('[data-slot="date-picker-time"] span')?.textContent],
        ["hours", () => document.querySelectorAll('[data-slot="date-picker-time"] select')[0]?.getAttribute("aria-label")],
        ["minutes", () => document.querySelectorAll('[data-slot="date-picker-time"] select')[1]?.getAttribute("aria-label")],
        ["done", () => [...document.querySelectorAll('[data-slot="date-picker-calendar"] > button')].at(-1)?.textContent],
      ] as const
    ).map(([key, read]): [string, MessageCase] => [
      `datePicker.${key}`,
      { render: (text) => <DateTimePicker defaultOpen defaultValue="2026-11-26T09:30" messages={text === undefined ? undefined : { [key]: text }} />, read },
    ]),
  ),
  "starRating.none": {
    render: (text) => <StarRating value={null} {...(text === undefined ? {} : { messages: { none: text } })} />,
    read: attributeOf('[data-slot="star-rating"]', "aria-label"),
  },
  "starRating.clear": {
    render: (text) => <StarRating value={2} label="Rating" isClearable onValueChange={() => undefined} {...(text === undefined ? {} : { messages: { clear: text } })} />,
    read: attributeOf('[data-slot="star-rating-clear"]', "aria-label"),
  },
  "helpTooltip.label": {
    render: (text) => <HelpTooltip {...(text === undefined ? {} : { label: text })}>Hint</HelpTooltip>,
    read: attributeOf('[data-slot="help-tooltip-trigger"]', "aria-label"),
  },
  ...Object.fromEntries(
    (
      [
        ["descending", "none"],
        ["ascending", "descending"],
        ["none", "ascending"],
      ] as const satisfies readonly (readonly [SortDirection, SortDirection])[]
    ).map(([next, direction]) => [
      `tableSortHead.${next}`,
      {
        render: (text: string | undefined) => (
          <table>
            <thead>
              <tr>
                <TableSortHead direction={direction} onSortChange={() => undefined} {...(text === undefined ? {} : { label: text })}>
                  Amount
                </TableSortHead>
              </tr>
            </thead>
          </table>
        ),
        read: textOf('[data-slot="table-sort-label"]'),
      },
    ]),
  ),
  // The view settings' panel, open, with a shown and a hidden column, so every heading and button renders.
  ...Object.fromEntries(
    (
      [
        ["trigger", attributeOf('[data-slot="table-view-settings-trigger"]', "aria-label")],
        ["title", textOf('[data-slot="table-view-settings"] h2')],
        ["shown", textOf('[data-group="shown"] h3')],
        ["hidden", textOf('[data-group="hidden"] h3')],
        ["showAll", textOf('[data-slot="table-view-settings-show-all"]')],
        ["hideAll", textOf('[data-slot="table-view-settings-hide-all"]')],
        ["reorder", attributeOf('[data-slot="table-view-settings"] [data-slot="sortable-list"]', "aria-label")],
      ] as const
    ).map(([key, read]): [string, MessageCase] => [
      `tableViewSettings.${key}`,
      {
        render: (text) => (
          <TableViewSettings
            defaultOpen
            canReorder
            columns={[
              { id: "a", label: "A", isVisible: true },
              { id: "b", label: "B", isVisible: false },
            ]}
            onChange={() => undefined}
            messages={text === undefined ? undefined : { [key]: text }}
          />
        ),
        read,
      },
    ]),
  ),
  "filterChip.add": { render: (text) => <FilterChipAdd label={text}>{null}</FilterChipAdd>, read: textOf('[data-slot="filter-chip-add"] span') },
  ...Object.fromEntries(
    (["done", "current", "todo", "failed"] as const satisfies readonly StepState[]).map((state) => [
      `steps.${state}`,
      {
        render: (text: string | undefined) => (
          <Steps label="Run" steps={[{ key: "one", title: "One", state }]} stateLabels={text === undefined ? undefined : { [state]: text }} />
        ),
        read: () => document.querySelector('[data-slot="steps"] .sr-only')?.textContent?.replace(/^, /, ""),
      },
    ]),
  ),
  "board.instructions": {
    render: (text) => (
      <Board
        label="Board"
        columns={[{ id: "todo", label: "To do", items: ["a"] }]}
        onMove={() => undefined}
        renderCard={(id) => id}
        {...(text === undefined ? {} : { instructions: text })}
      />
    ),
    read: () => {
      const describedBy = document.querySelector('[data-slot="board-card"]')?.getAttribute("aria-describedby") ?? "";
      return document.getElementById(describedBy)?.textContent;
    },
  },
  "board.sectionInstructions": {
    render: (text) => (
      <Board
        label="Board"
        columns={[{ id: "todo", label: "To do", sectionsMovable: true, sections: [{ id: "s", label: "S", header: "S", items: [] }] }]}
        onMove={() => undefined}
        onMoveSection={() => undefined}
        renderCard={(id) => id}
        {...(text === undefined ? {} : { sectionInstructions: text })}
      />
    ),
    read: () => {
      const describedBy = document.querySelector('[data-slot="board-section-handle"]')?.getAttribute("aria-describedby") ?? "";
      return document.getElementById(describedBy)?.textContent;
    },
  },
  "board.empty": {
    render: (text) => (
      <Board label="Board" columns={[{ id: "todo", label: "To do", items: [] }]} onMove={() => undefined} renderCard={(id) => id} emptyText={text} />
    ),
    read: textOf('[data-slot="board-column-empty"]'),
  },
  "sortable.instructions": {
    render: (text) => (
      <SortableList label="List" items={["a"]} onReorder={() => undefined} {...(text === undefined ? {} : { instructions: text })}>
        <SortableItem id="a">A</SortableItem>
      </SortableList>
    ),
    read: () => {
      const describedBy = document.querySelector('[data-slot="sortable-item"]')?.getAttribute("aria-describedby") ?? "";
      return document.getElementById(describedBy)?.textContent;
    },
  },
  "sortable.handle": {
    render: (text) => (
      <SortableList label="List" items={["a"]} onReorder={() => undefined} dragBy="handle">
        <SortableItem id="a">
          <SortableHandle label={text} />
        </SortableItem>
      </SortableList>
    ),
    read: attributeOf('[data-slot="sortable-handle"]', "aria-label"),
  },
  // The file input's button with one file and with several, and its empty name.
  ...Object.fromEntries(
    ([
      ["choose", false],
      ["chooseMany", true],
    ] as const).map(([key, multiple]) => [
      `fileInput.${key}`,
      {
        render: (text: string | undefined) => (
          <FileInput multiple={multiple} messages={text === undefined ? undefined : { [key]: text }} onFilesSelected={() => undefined} />
        ),
        read: textOf('[data-slot="file-input-button"]'),
      },
    ]),
  ),
  "fileInput.none": {
    render: (text) => <FileInput messages={text === undefined ? undefined : { none: text }} onFilesSelected={() => undefined} />,
    read: textOf('[data-slot="file-input-name"]'),
  },
  // The upload field's button and drop hint, with one file and with several.
  ...Object.fromEntries(
    ([
      ["choose", true, '[data-slot="button"]'],
      ["chooseOne", false, '[data-slot="button"]'],
      ["drop", true, '[data-slot="upload-drop-hint"]'],
      ["dropOne", false, '[data-slot="upload-drop-hint"]'],
    ] as const).map(([key, multiple, selector]) => [
      `upload.${key}`,
      {
        render: (text: string | undefined) => (
          <UploadField label="Files" multiple={multiple} messages={text === undefined ? undefined : { [key]: text }} onFilesSelected={() => undefined} />
        ),
        read: textOf(selector),
      },
    ]),
  ),
  "upload.dropping": {
    render: (text) => <UploadField label="Files" messages={text === undefined ? undefined : { dropping: text }} onFilesSelected={() => undefined} />,
    // Dragged over first, so the hint reads "drop to add".
    read: () => {
      const area = document.querySelector('[data-slot="upload-drop-area"]');
      if (area !== null) fireEvent.dragOver(area, { dataTransfer: { files: [], dropEffect: "none" } });
      return document.querySelector('[data-slot="upload-drop-hint"]')?.textContent;
    },
  },
  // A file named "{name}", so the filled-in text reads as the template itself.
  ...Object.fromEntries(
    ([
      ["retry", "failed", () => document.querySelector('[data-slot="upload-item-actions"] [data-slot="button"]')?.textContent],
      ["pause", "uploading", attributeOf('[data-slot="upload-item-actions"] [data-slot="button"]', "aria-label")],
      ["resume", "paused", attributeOf('[data-slot="upload-item-actions"] [data-slot="button"]', "aria-label")],
      ["progress", "uploading", attributeOf('[data-slot="progress"]', "aria-label")],
    ] as const).map(([key, state, read]) => [
      `upload.${key}`,
      {
        render: (text: string | undefined) => (
          <UploadItem
            item={{ ...UPLOAD_ITEM, state }}
            messages={text === undefined ? undefined : { [key]: text }}
            onRetry={() => undefined}
            onPause={() => undefined}
            onResume={() => undefined}
          />
        ),
        read,
      },
    ]),
  ),
  "upload.remove": {
    render: (text) => <UploadItem item={UPLOAD_ITEM} messages={text === undefined ? undefined : { remove: text }} onRemove={() => undefined} />,
    read: attributeOf('[data-slot="upload-item-actions"] [data-slot="button"]', "aria-label"),
  },
  ...Object.fromEntries(
    (["queued", "uploading", "paused", "done", "failed"] as const satisfies readonly UploadState[]).map((state) => [
      `upload.${state}`,
      {
        render: (text: string | undefined) => <UploadItem item={{ ...UPLOAD_ITEM, state }} messages={text === undefined ? undefined : { [state]: text }} />,
        read: textOf('[data-slot="status-label"]'),
      },
    ]),
  ),
  "upload.summaryLabel": {
    render: (text) => <UploadSummary items={[UPLOAD_ITEM]} messages={text === undefined ? undefined : { summaryLabel: text }} />,
    read: attributeOf('[data-slot="upload-summary"]', "aria-label"),
  },
  "videoPlayer.label": {
    render: (text) => <VideoPlayer src="draft.mp4" label="Draft" messages={text === undefined ? undefined : { label: text }} />,
    read: attributeOf('[data-slot="video-player"]', "aria-label"),
  },
  "videoPlayer.play": {
    render: (text) => <VideoPlayer src="draft.mp4" label="Draft" messages={text === undefined ? undefined : { play: text }} />,
    read: attributeOf('[data-slot="video-player-play"]', "aria-label"),
  },
  "videoPlayer.timeline": {
    render: (text) => <VideoPlayer src="draft.mp4" label="Draft" messages={text === undefined ? undefined : { timeline: text }} />,
    read: attributeOf('[data-slot="video-player-timeline"]', "aria-label"),
  },
  "videoPlayer.marks": {
    render: (text) => <VideoPlayer src="draft.mp4" label="Draft" marks={[{ id: "a", seconds: 1, label: "Note" }]} messages={text === undefined ? undefined : { marks: text }} />,
    read: attributeOf('[data-slot="video-player-marks"]', "aria-label"),
  },
  "voiceRecorder.label": {
    render: (text) => <VoiceRecorder onSend={() => Promise.resolve({ ok: true })} messages={text === undefined ? undefined : { label: text }} />,
    read: attributeOf('[data-slot="voice-recorder"]', "aria-label"),
  },
  "voiceRecorder.ready": {
    render: (text) => <VoiceRecorder onSend={() => Promise.resolve({ ok: true })} messages={text === undefined ? undefined : { ready: text }} />,
    read: textOf('[data-slot="voice-recorder-status"]'),
  },
  "voiceRecorder.record": {
    render: (text) => <VoiceRecorder onSend={() => Promise.resolve({ ok: true })} messages={text === undefined ? undefined : { record: text }} />,
    read: textOf('[data-slot="voice-recorder-actions"] [data-slot="button"]'),
  },
  // The document parts whose text shows at once (MR-344 of an adopting app); the rest need a loaded document and are
  // checked in tests/notion/Document.test.tsx.
  "document.close": {
    render: (text) => (
      <DocumentViewer open onOpenChange={() => undefined} title="Ticket" contentType="text/plain" source={{ blob: new Blob(["x"]) }} messages={text === undefined ? undefined : { close: text }} />
    ),
    read: attributeOf('[data-slot="document-viewer-close"]', "aria-label"),
  },
  "document.unsupported": {
    render: (text) => (
      <DocumentViewer open onOpenChange={() => undefined} title="Ticket" contentType="text/plain" source={{ blob: new Blob(["x"]) }} messages={text === undefined ? undefined : { unsupported: text }} />
    ),
    read: textOf('[data-slot="document-viewer-error"]'),
  },
  "document.loading": {
    render: (text) => (
      <DocumentViewer
        open
        onOpenChange={() => undefined}
        title="Ticket"
        contentType="application/pdf"
        source={{ url: "/never" }}
        fetchFile={() => new Promise<Blob>(() => undefined)}
        messages={text === undefined ? undefined : { loading: text }}
      />
    ),
    read: textOf('[data-slot="document-viewer-loading"]'),
  },
  "document.offline": {
    render: (text) => <DocumentRow title="Ticket" contentType="application/pdf" size={1000} isOffline onOpen={() => undefined} messages={text === undefined ? undefined : { offline: text }} />,
    read: textOf('[data-slot="status-label"]'),
  },
  "document.open": {
    render: (text) => <DocumentRow title="Ticket" contentType="application/pdf" size={1000} onOpen={() => undefined} messages={text === undefined ? undefined : { open: text }} />,
    read: () => document.querySelector('[data-slot="document-row-open"] .sr-only')?.textContent?.trim(),
  },
  "externalLink.newTab": {
    render: (text) => (
      <ExternalTextLink href="https://example.com" {...(text === undefined ? {} : { hint: text })}>
        Docs
      </ExternalTextLink>
    ),
    read: () => document.querySelector('[data-slot="external-text-link"] .sr-only')?.textContent?.replace(/^ \(|\)$/g, ""),
  },
  "spinner.label": { render: (text) => <Spinner {...labelled(text)} />, read: attributeOf('[role="status"]', "aria-label") },
  "command.title": { render: (text) => <CommandDialog open title={text} />, read: textOf('[data-slot="dialog-title"]') },
  "command.description": { render: (text) => <CommandDialog open description={text} />, read: textOf('[data-slot="dialog-description"]') },
};

function readMessage(path: string): string {
  const [group = "", key = ""] = path.split(".");
  const messages = notionMessages.en as unknown as Record<string, Record<string, string>>;
  return messages[group]?.[key] ?? "";
}

const MESSAGE_PATHS = Object.entries(notionMessages.en).flatMap(([group, texts]) => Object.keys(texts).map((key) => `${group}.${key}`));
// Checked elsewhere: the phone sheet's copy where a phone is stubbed (tests/behaviour/sidebar.test.tsx), the drag
// announcements during a keyboard drag and a section handle's name (tests/notion/Sortable.test.tsx, tests/notion/Board.test.tsx), the count of several picked files with the
// number filled in (tests/notion/FileInput.test.tsx), the texts of a loaded or broken document
// (tests/notion/Document.test.tsx), the words after a copy and a refused one (tests/notion/CopyButton.test.tsx), an external link's hint
// with its destination filled in (tests/notion/ExternalLink.test.tsx), an upload summary's counts with their numbers
// filled in (tests/notion/Upload.test.tsx).
const CHECKED_ELSEWHERE = new Set([
  "upload.summary",
  "upload.summaryUploading",
  "upload.summaryQueued",
  "upload.summaryPaused",
  "upload.summaryFailed",
  "copy.copied",
  "copy.failed",
  "externalLink.newTabAt",
  "document.zoomIn",
  "document.zoomOut",
  "document.zoom",
  "document.pageCount",
  "document.pageCountOne",
  "document.page",
  "document.failed",
  "fileInput.count",
  "sidebar.mobileTitle",
  "sidebar.mobileDescription",
  "board.pickedUp",
  "board.moved",
  "board.dropped",
  "board.cancelled",
  "board.pickedUpInSection",
  "board.movedInSection",
  "board.droppedInSection",
  "board.sectionHandle",
  "board.sectionPickedUp",
  "board.sectionMoved",
  "board.sectionDropped",
  "board.sectionCancelled",
  "sortable.pickedUp",
  "sortable.moved",
  "sortable.dropped",
  "sortable.cancelled",
  // Texts with the stars filled in: tests/notion/StarRating.test.tsx checks them with the app's words.
  "starRating.value",
  "starRating.star",
  // Texts with a second, a time or a label filled in, and Pause, which needs a playing video:
  // tests/notion/VideoPlayer.test.tsx checks them with the app's words.
  "videoPlayer.pause",
  "videoPlayer.back",
  "videoPlayer.forward",
  "videoPlayer.time",
  "videoPlayer.mark",
  // The recorder's later phases need a microphone: tests/notion/VoiceRecorder.test.tsx walks them with the app's words.
  ...Object.keys(notionMessages.en.voiceRecorder)
    .filter((key) => !["label", "ready", "record"].includes(key))
    .map((key) => `voiceRecorder.${key}`),
]);

describe("the message layer", () => {
  it("has a case for every built-in text", () => {
    expect([...Object.keys(CASES), ...CHECKED_ELSEWHERE].sort()).toEqual([...MESSAGE_PATHS].sort());
  });

  it.each(MESSAGE_PATHS.filter((path) => !CHECKED_ELSEWHERE.has(path)))("%s is English by default and the app's text when given", (path) => {
    const messageCase = CASES[path];
    if (messageCase === undefined) throw new Error(`no case for ${path}`);

    render(messageCase.render(undefined));
    expect(messageCase.read()).toBe(readMessage(path));
    cleanup();

    render(messageCase.render("App text"));
    expect(messageCase.read()).toBe("App text");
  });
});
