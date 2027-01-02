# Changelog

Newest first. Each version lists what changed for an app that uses the theme. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## 0.70.1

- **An icon's own size inside a `Badge` or a `Status` (issue 2183).** Since 0.70.0 a size utility on the icon
  (`<TriangleAlert aria-hidden="true" className="size-3.5" />`) applies, as it does in a `Button`: the badge's own icon
  size (12 px in a `Badge`, 16 px in a `Status`) and its other icon rules (`shrink-0`, `pointer-events-none`) apply only
  where the icon sets nothing. In 0.69.0 the badge's rules won and the icon's utility never applied. The 0.70.0 notes
  left this out; the README and a test now name it. No code change.
  - Migrate: remove a size utility from an icon inside a `Badge` or a `Status` to keep the badge's size.

## 0.70.0

- **Short class lists on list rows (issue 2176).** `Badge`, `Status`, `Button` and `SortableItem` render a few short
  component classes instead of their whole utility lists: a `Status` went from about 540 characters of `class` to
  55, a default `Button` from 645 to 50, a `SortableItem` from 274 to 40. On the 58-row list screen of the issue that is about 52 KB
  less markup to parse per render. The utilities ship once in `theme.css` as the theme's `componentClasses`
  (theme-kit 0.1.12), compiled by the app's Tailwind; the look is unchanged (visual baselines, light and dark).
  `badgeVariants()` and `buttonVariants()` return the same short classes.
  - Migrate: nothing for an app that imports `theme.css`. A `className` passed to these components still wins over
    their own utilities. A test that asserted a utility on one of them (`toHaveClass("h-7")`) now sees
    `notion-btn-size-default`; assert the `data-variant` / `data-size` attributes or the computed style instead.
    `buttonVariants({ size: "xs" })` used without `cn` no longer carries both `gap-1.5` and `gap-1`: its gap is the
    intended `gap-1`.
  - Look change not named at release (issue 2183, see 0.70.1): a size utility on an icon inside a `Badge` or a
    `Status` now applies (in 0.69.0 the badge's icon size won). Remove it to keep the badge's size.

## 0.69.0

- **The sidebar's labels load when a sidebar first folds to icons.** `SidebarMenuButton`'s `tooltip` shows only
  beside a folded desk sidebar, but every page with a `SidebarProvider` loaded Radix's tooltip and the positioning
  library with its first scripts (about 35 KB gzipped where no select, popover or menu needs the library anyway). Now
  they load when a sidebar first folds, or starts folded, and the buttons are drawn alone until then; a page whose
  sidebar stays open never loads them. When the labels arrive the menu buttons are wrapped, which mounts them again
  once; the button that held the focus keeps it. `SidebarProvider` no longer renders a `TooltipProvider` around the
  app, so `Tooltip` provides for itself when no `TooltipProvider` of the theme is above it, and uses the app's
  provider (its `delayDuration` included) when there is one. README "What loads when first needed".
  - Migrate: nothing. An app that renders Radix's own `Tooltip.Provider` (not the theme's `TooltipProvider`) around
    the theme's `Tooltip` gets the theme's default provider nested inside it: switch to `TooltipProvider`.
- **New: `DeferredToaster` and `deferredToast`, toasts without sonner in the first scripts.** `DeferredToaster`
  takes `Toaster`'s props, renders nothing until `deferredToast` is first called, then loads the toast stack (about
  10 KB gzipped) and shows what was asked meanwhile, in the order asked. `deferredToast(message, options?)` and its
  `.success`, `.error`, `.info`, `.warning` take sonner's message and options and return nothing. `Toaster` and
  `toast` are unchanged.
  - Migrate: optional. In the layout `<Toaster … />` becomes `<DeferredToaster … />`, and every `toast(…)` /
    `toast.success(…)` of the app becomes `deferredToast(…)` / `deferredToast.success(…)`; keep `Toaster` and `toast`
    where the app uses the returned id, `toast.promise`, `toast.dismiss` or `toast.custom`.

## 0.68.3

- Dependencies (#2131): `lucide-react` ^1.96.0.

## 0.68.2

- **A Server Component that imports the theme no longer sends every client component to the browser (#2123).** The
  entry re-exported its `ui` modules with a star. A bundler cannot read the names of a star re-export of a
  `"use client"` module from the server side, so a page whose Server Components imported anything from the package
  loaded all 26 client components with their Radix packages and `cmdk`, used or not. The entry now names every
  export, as it did for the compositions. The names are the same (340). An adopting app's lightest screen went from
  311.8 KB to 269.6 KB of gzipped script. README "Imports from Server Components".
  - Migrate: nothing.

## 0.68.1

- **`formatFileSize` keeps one `Intl.NumberFormat` per locale and unit (#2115).** It built a new formatter on every
  call, about 1 ms a call in a browser (a list of 50 `Upload` rows or a client-side size cell paid it per row). The
  text is the same.

## 0.68.0

- **The phone `Sidebar` closes on a page link, and a link to the current page leaves no extra back (#2075).** Below
  `md` a plain press on a same-origin link inside the `Sidebar` sheet closes it, after the link's own handler started
  the navigation; `closeOnNavigate={false}` turns it off. A window (`Sheet`, `Dialog`, `AlertDialog`) closed by a link
  to the address already shown (hash included) now goes back over its history entry, as when it is closed any other
  way: the router replaces that entry or nothing happens, so keeping it cost a second Back. README "Sidebar on a phone
  closes on a page link".
  - Migrate: drop an app's own `setOpenMobile(false)` on its sidebar links (harmless if kept). An app that wants its
    menu to stay open after a link press passes `closeOnNavigate={false}`.

## 0.67.0

- **`StarRating`: 1 to 5 stars, shown or picked (#2038).** Read only, one image named by its value; with
  `onValueChange`, a radio group of stars picked by click, tap or the arrow keys, with a hover preview, an optional
  clear button and 44 px targets with `size="touch"`. The given stars fill in the palette's yellow. Texts through
  `messages` (`notionMessages.en.starRating`). README "`StarRating`".
  - Migrate: nothing.

## 0.66.0

- **`VideoPlayer`: a video with the theme's own controls.** Inline playback, play and pause, a step back and forward,
  the time and the length in tenths, a timeline to tap or drag (touch-safe on iOS), marks at given seconds that jump
  there, a slot for the app's actions and one for its load message; space and the arrows on a desk; 44 px targets
  below `md` and the safe areas. The app keeps its load rules through `videoRef`, `onError` and `onLoadedData`.
  Helpers `formatVideoTime`, `getTimelineSeconds`, `getTimelinePercent`, `clampVideoSeconds`. README "`VideoPlayer`".
  A server-rendered video shows its length even when it loaded before hydration.
  - Migrate: nothing.

## 0.65.2

- **A link inside a window lands on its page (#2035).** Since 0.65.0 a link in a `Sheet` or `Dialog` (a phone menu's
  section links) closed the window, and the window's going back over its entry arrived after the router's push and
  undid the navigation. A window closed within a second of a click on a same-origin link now keeps its entry, and the
  back gesture steps over every entry whose window is no longer open (also one left before a reload), so no extra back
  step is left. README "`dialog`, `alert-dialog`".
  - Migrate: nothing.

## 0.65.1

- **A docked `SidePanel` casts no shadow.** `layout="list"` and `layout="beside"` sit next to the canvas as columns of
  the page, so they keep only their border; the menu shadow fell over the column beside a `list` panel and read as a
  darker box. `over` and `left`, which float over the canvas, keep `shadow-menu`.
  - Migrate: nothing.

## 0.65.0

- **The back gesture closes the open window first, not the page (#2032).** `Dialog`, `Sheet` and `AlertDialog` give an
  open window one history entry at the current URL: back (an installed PWA on iOS, Android's back button, the browser's
  Back) closes the top window and leaves the page where it is, and the next back leaves the page. Nested windows close
  one at a time. A window closed another way goes back over its entry, so no extra back step is left; a route change is
  never undone. README "`dialog`, `alert-dialog`".
- **`useAfterWindowClose()`** runs a navigation asked together with closing a window after the window's own back, so
  the new page lands on the page's entry and no extra back step is left. `useCloseOnBack(isOpen, onClose)` for a window
  the app builds itself.
  - Migrate: nothing for most apps. A handler that closes a window and calls `router.push` (or writes its own history
    entry) in the same step wraps the navigation in `afterWindowClose(...)`.
  - An app that keeps its own history entry for a window (a side panel whose URL
    carries the open item) sets `closeOnBack={false}` on that root, or its own entry and the theme's add up. A test
    that counts `history.length` or `pushState` calls while a window is open sees one more entry per open window.

## 0.64.2

- **A long word no longer widens the page on a phone (#1998).** `PageLayout`'s column has a minimum of zero
  (`grid-cols-1`), so a direct child holding a long unbreakable word (an issued token in a `break-words` box) wraps
  inside a 390 px screen instead of setting the column's width.
  - Migrate: nothing. An app that wraps a `PageLayout` child in `<div className="min-w-0">` as a workaround can drop
    the wrapper.

## 0.64.1

- Dependencies (#1865): `lucide-react` ^1.94.0, `radix-ui` ^1.9.1, `tw-animate-css` ^1.5.0. With radix-ui 1.9 a
  `DropdownMenuSub defaultOpen` opens its submenu, and a Popover with a `PopoverAnchor` sits under the anchor.

## 0.64.0

- **A dialog with a fifth of the window free on a desktop.** `DialogContent size="inset"` covers the window below `lg`,
  as `full`, and from `lg` is a rounded popup with 20% of the window free on every side (60% of its width and height),
  keeping `full`'s column that scrolls inside, the safe-area borders and the footer at the bottom. README "`dialog`,
  `alert-dialog`".
  - Migrate: nothing. To adopt: an app that adds `lg:inset-[20%] lg:h-auto lg:max-h-none lg:w-auto lg:rounded-xl` to
    `size="full"` sets `size="inset"` and drops those classes.

## 0.63.0

- **An upload's summary.** `UploadSummary` takes the `UploadList`'s items and draws, over the list, the files done out
  of all ("3 of 12 uploaded"), each open count that is not zero (uploading, queued, paused, failed) in its state's
  colour, and one bar of the bytes sent, green once every file is done. New copy keys `summaryLabel`, `summary`,
  `summaryUploading`, `summaryQueued`, `summaryPaused`, `summaryFailed` in `notionMessages.en.upload`. README
  "`UploadField`, `UploadList`, `UploadItem`".
  - Migrate: nothing. To adopt: render `<UploadSummary items={items} />` above the field or the list, and add the
    `summary*` keys to the app's upload messages.
- **Header actions on the title row on a phone.** `PageHeader actionsPlacement="title-row-always"` keeps the actions on
  the title's row at every width (`"title-row"` still moves them under the description below md). README
  "`PageHeader` `actionsPlacement`".
  - Migrate: nothing.

## 0.62.1

- Dependencies (#1774): `lucide-react` ^1.89.0, `radix-ui` ^1.8.4.

## 0.62.0

- **A fold row reports when it opens.** `FoldRow` takes `onOpenChange(isOpen)`, called each time the reader opens or
  folds the row (the native `toggle` event), so a client list can render a row's opened content only once it is open
  and keep a long list's hidden content out of the page and its payload. Without it nothing changes. README
  "`FoldRow`".
  - Migrate: nothing. To adopt: in a client component, keep `isOpen` in state, pass `onOpenChange={setIsOpen}` and
    render the children only while open.

## 0.61.0

- **A full-screen dialog.** `DialogContent size="full"` covers the whole window on a phone and on a desktop (`h-dvh`,
  full width, no translate, no rounded corners): its content sits at the top of a column that scrolls inside, the
  sticky `DialogHeader` and `DialogFooter` and the close button work as for `lg`, a footer stays at the window's
  bottom when the content is short, and transparent borders as wide as the safe-area insets keep it clear of a
  phone's notch and home indicator. README "dialog".
  - Migrate: nothing. To adopt: replace a full-screen class override on `DialogContent` with `size="full"`.

## 0.60.0

- **The loading state's counters under a nonce policy.** `RouteLoading`, `LaunchScreen` and `TopLoadingBar` take
  `nonce` and stamp their inline counter script with it, so an app that enforces a nonce-based Content-Security-Policy
  (`@softure-ai/security/csp`) no longer has the counters blocked. The script keeps its nonce through hydration (a
  browser hides a parsed script's nonce, so the attribute is not compared). README "`RouteLoading`".
  - Migrate: nothing. To adopt: `nonce={getCspNonce(await headers())}` in `app/loading.tsx`.

## 0.59.0

- `DocumentViewer` zooms and moves by touch like a phone's photo viewer: one finger drags the document in any
  direction and glides on after a flick, two fingers pinch it between 50 % and 300 % around the point between them
  (live, then drawn again sharp), and a double tap zooms to 200 % on the tapped point or back to the fitted width. The
  scroll area takes every touch itself, so the page under the viewer no longer zooms instead of the document; a mouse
  and the keyboard scroll as before. The zoom buttons step on from a pinched zoom, and every zoom keeps its point in
  place (the middle of the screen for a button). A page or an image wider than the screen now scrolls to both of its
  edges (it overflowed to the left, out of reach). An image is sized in pixels of the fitted width, like a PDF page.
  New exports: `useDocumentGestures`, `clampDocumentZoom`, `getNextZoomStep`, `getDoubleTapZoom`, `getPinchZoom`,
  `getScrollForFocus`, `getPinchTransform`, `DOCUMENT_MIN_ZOOM`, `DOCUMENT_MAX_ZOOM`, `DOCUMENT_DOUBLE_TAP_ZOOM`,
  `DOCUMENT_ZOOM_EPSILON` (the helpers live in a plain module, usable from Server Components).

## 0.58.1

- Dependencies (#1692): `lucide-react` ^1.87.0.

## 0.58.0

- `CopyButton` says when the clipboard refuses (#1688): a refused write or a page without a clipboard shows a crossed
  copy icon and `failedLabel` ("Copy failed") for two seconds, announced politely, instead of nothing.
  `onCopy(outcome)` reports `"copied" | "failed"` (type `CopyButtonOutcome`) after every press; `onCopied` stays.
  `isIconOnly` shows only the icon, with the current label as the button's visually hidden name (`size` defaults to
  `icon`). `data-copy-state` names the state.
- `toast` is exported next to `Toaster`, from the same sonner copy, so an app's toasts (e.g. "Address copied") land in
  the theme's stack without installing `sonner` itself.

## 0.57.0

- `VoiceRecorder`: record a voice reading a text (a prompter's sentence above the controls): a microphone picker that
  remembers the choice, a level meter, a countdown, record and stop, the take to listen to, a retake and the app's
  send with its progress and Send again after a failure. The browser's echo cancellation, noise suppression and
  automatic gain are off and 48 kHz mono is asked for; the format is the best the browser records (ALAC in MP4, PCM
  in WebM, Opus, AAC). Plain parts for an app or a test: `pickVoiceRecordingFormat`, `buildVoiceConstraints`,
  `classifyMicrophoneError`, `measureVoiceLevel`, `formatVoiceTime`, `listVoiceMicrophones`, `chooseVoiceMicrophone`,
  `readRememberedMicrophone`, `rememberMicrophone`. Copy: `notionMessages.en.voiceRecorder`. An app drops its own
  `getUserMedia` and `MediaRecorder` code.

## 0.56.0

- `Board`: a whole section into a column of cards (#1681). A column of cards with `takesSections: true` (or its own
  `acceptsSection`, which also narrows) takes a section from a column with `sectionsMovable`: a dashed
  `board-section-slot` shows between its cards where the section's cards would start, the keyboard reaches it with
  left and right and moves the slot with up and down, and the drop calls `onMoveSection` with `toIndex` counted among
  that column's cards. `applyBoardSectionMove` inserts the section's cards into the column's `items` there and removes
  the section. A column of cards that does not opt in still refuses sections. An app drops its own flattening of a
  section into its queue.

## 0.55.0

- `SidebarCollapseToggle` (#1676): a ready toggle for the top of the desktop menu (`SidebarHeader`) that folds
  `Sidebar collapsible="icon"` to a rail of icons and back, named for what it does next ("Collapse menu" / "Expand
  menu", `collapseLabel` / `expandLabel`), with `aria-expanded`, `aria-keyshortcuts="Control+B Meta+B"` and the
  `PanelLeftClose` / `PanelLeftOpen` icon, hidden below `md`. An app drops its own toggle.
- Kept sidebar state on the server (#1676): `SIDEBAR_STATE_COOKIE` (`sidebar_state`) and
  `readSidebarDefaultOpen(value)` (only `"false"` folds) give `SidebarProvider defaultOpen` the user's choice on the
  first render, from a plain module a Server Component can call. The cookie now lives 400 days
  (`SIDEBAR_STATE_MAX_AGE`, the browser's maximum) instead of 7. An app drops its hard-coded cookie name and its own
  long-lived cookie.
- `Board` sections as cards, moved as a whole (#1677): `variant: "card"` on a section (or `sectionVariant` on the
  board) draws it as a bordered `bg-card` surface around its header and inset cards. With `onMoveSection`, a column
  with `sectionsMovable` gets a drag handle in each section header (`sectionHandleLabel`, default `Move {section}`):
  mouse, long press and keyboard (Space or Enter, up and down among sections, left and right to the next column that
  takes it, filtered by `acceptsSection(id, fromColumn)`), a dashed slot and a copy that follows the pointer, and the
  announcements `sectionPickedUp`, `sectionMoved`, `sectionDropped`, `sectionCancelled` with `sectionInstructions`.
  `onMoveSection({ id, fromColumn, toColumn, fromIndex, toIndex })` and `applyBoardSectionMove(columns, move)`. A column
  of cards takes no section. Boards without these props render as before.

## 0.54.0

- `ExternalLinkProvider` (#1664): set the external-link hint copy once (`messages={{ newTab, newTabAt }}`), and every
  `ExternalTextLink` and `ListEntry` with `external` below it announces it; a text left out stays English and a link's
  own `hint` still wins. The links stay Server Components: only their hidden hint, the new client `ExternalLinkHint`,
  reads the copy. `describeExternalLink(target, messages?)` takes the copy as a second argument. An app drops its own
  context and the `hint` on every link.
- `ExternalTextLink` inherits the line's text colour (`text-inherit` in place of `text-foreground`; the underline stays
  `decoration-border`), so a link in a red or muted line keeps that colour. An app drops `className="text-inherit"`.

## 0.53.0

- `TabBar` tab `title` (#1658): a tab's `title` renders as `title` on its link (and reaches `linkComponent`, whose
  props type gains `title`), so a short label (`APP`) shows its full name (`owner/APP`) as the native tooltip. A tab
  without it renders unchanged markup. An app drops the client `linkComponent` that looked the title up by `data-tab`.

## 0.52.0

- `PageHeader` `actionsPlacement` (#1652): `"title-row"` puts the actions (with the `status`) on the title's row from
  md up, right-aligned and centred on the title, with a long title wrapping to their left; below md they stay under
  the description. `"below"` (the default) keeps today's layout. The actions wrapper now carries
  `data-slot="page-header-actions"` in both placements. An app drops the arbitrary variants it put on the header to
  move its last child next to the title.

## 0.51.0

- `ListEntry` `external`, `GitHubIcon` and `ExternalTextLink` (#1634): a row whose `href` leaves the app takes
  `external` (`true`, or `{ icon, label, hint }`): the link opens in a new tab with `rel="noreferrer"` (also through
  `linkComponent`), the theme's external-link icon (or `icon`, such as `<GitHubIcon />`) stands in the chevron's place
  at `size-4` in the muted colour, and a visually hidden hint in brackets after the title says "opens in <label>, new tab"
  (`notionMessages.en.externalLink`, or `hint`). A row without `external` is unchanged. `GitHubIcon` draws the GitHub
  mark in `currentColor` at lucide's size; `ExternalTextLink` is the same look for a link inside text. An app drops
  its wrapper around `linkComponent` that only set `target` and `rel`, and its vendored GitHub SVG.
- `TabBar` status marks, no current tab and nested strips (#1635): a tab's `status` (`{ tone: "success" | "warning" |
  "danger" | "neutral", label }`) draws a 14 px mark after its label and count in the tone's colour (check, alert
  triangle, x, hollow dot), hidden from assistive technology, with `label` as visually hidden text in the tab's name.
  `current` takes `null`: no tab is marked current and nothing scrolls. `level="sub"` draws a strip nested under another
  without its own border, with 24 px tabs and the current tab as a filled pill. Without the new props the markup is
  unchanged. An app drops the coloured icons it put in `icon` to show a state.
- `Board` cancels a drop released over a column that refuses the card (#1636): over a read-only column, or one whose
  `accepts` says no, the board has no target, so the card goes back to where it started, `onMove` does not fire,
  `onDragEnd` gets `null` and the `cancelled` announcement is read. Before, the drop landed at the last place the
  pointer had passed in the card's own column. A drop in the gap between cards or columns still lands at the last
  place shown. An app's e2e no longer has to steer around other cards to prove that a drop on a read-only column
  changes nothing.

## 0.50.0

- `Board` sections, a column header slot and the fill layout (#1631): a column takes `sections` (`{ id, label, header,
  items, isOpenInitially? }`) instead of `items`, each a fold with the app's header over its cards, folded by default;
  a folded section's cards take no drop and the keyboard skips them, a drop on a section's header lands at its end,
  the column count is its cards. `onMove` carries `fromSection` / `toSection`, `applyBoardColumnsMove(columns, move)`
  applies a move to the columns, and the `...InSection` announcements name the section. `renderColumnHeader(columnId)`
  puts a control at the top of a column; `layout="fill"` shares the row equally from `xl` with no scroller; `hidden`
  on a column leaves it out, and the keyboard skips columns the app hides with CSS. `BoardColumnData` is now a union
  (`items` or `sections`): an app that spreads a column and sets `items` types it as the flat variant. An app drops its
  own column layout and "Move to..." menu for the board.

## 0.49.0

- `AlertDialogBody` (#1628): a long confirmation scrolls inside the alert while its header and footer stay in view.
  With a body inside, `AlertDialogContent` is capped at the viewport's gutter (`max-h-[calc(100dvh-2rem)]`) and
  becomes a column; `AlertDialogHeader` and `AlertDialogFooter` keep their height (`shrink-0`, no change in an alert
  without a body). `data-slot="alert-dialog-body"` marks it. An app drops its own `max-h-80 overflow-y-auto` wrapper
  around the list for `AlertDialogBody`.

## 0.48.0

- `PageHeader` `status` (#1625): how fresh the page's data is ("Read 14:02", "Updated 2 Dec") sits on the actions row,
  after the actions, in small muted text, pushed to the end with `ms-auto`, so it stays on the right when it wraps under
  the actions on a phone; with no actions it is alone on that row, on the right. `data-slot="page-header-status"` marks
  it. `PageLayout`'s `header` takes it too. Without `status` the markup is unchanged. An app drops its own flex wrapper
  around the actions.

## 0.47.0

- `RowActionsMenu` and `SortableHandle` (#1620): below `md` the menu button and the drag handle are the 44 × 44 touch
  target wherever they sit, not only inside a `ListEntry`; from `md` up they keep 28 × 28 and 24 × 24. The trigger
  takes `Button size="icon-touch-compact"` (`data-size="icon-touch-compact"`). An app drops its
  `className="max-md:size-touch-target"` on both.

## 0.46.0

- `Board` (#1607): a Kanban board whose cards move inside a column and between columns, by a long press on a touch
  screen, a mouse or the keyboard (up and down inside the column, left and right to the next column that takes the
  card), with the card shown in its target column during the drag. `onMove({ id, fromColumn, toColumn, fromIndex,
  toIndex })` on a drop and `applyBoardMove` for the new order; a column refuses cards with `accepts(id, fromColumn)`
  or is read-only with `disabled`; screen-reader announcements name the target column (`messages.board`);
  `SortableHandle` and `SortableActivator` work inside a card; `layout="stack"` stacks the columns below `md`, and the
  default row scrolls inside the board, never the page. Migration: none; an app that moves cards with its own dnd-kit
  wiring or a "Move to…" menu can use `Board`.
- `Badge` `wrap` (#1609): the badge grows in height and wraps its words instead of clipping them on one line (a long
  word breaks inside it), keeping its colours and padding, so a chip in a narrow column can be read whole; one line
  keeps the tag's 20 px, and the element carries `data-wrap="true"`. Migration: none; an app that passes
  `h-auto min-h-5 whitespace-normal break-words` through `className` can pass `wrap` instead.
- `FilterChip` and `FilterChipAdd` `size="touch"` (#1610): below `md` the pill is at least the touch target (44 px)
  high with a wider padding; from `md` up it stays 24 px. The default is unchanged. Migration: an app that passed
  `max-md:h-touch-target max-md:px-3` through `className` passes `size="touch"` instead.

## 0.45.0

- `PullToRefresh`: the pull down to refresh of an installed app on `@softure-ai/pwa` (its `usePullToRefresh`), where
  the browser has none of its own. A round chip slides down from the top edge, inside the safe-area inset, with the
  finger, its refresh icon turns with the pull and takes the primary
  colour once a release would refresh, and it spins while the page refreshes; the phase's copy is
  a polite status. Migration: none; an app mounts `<PullToRefresh {...usePullToRefresh()} {...messages.pullToRefresh} />`
  once near the root.

## 0.44.0

- `DetailRow` takes `tone` (#1577), a `Tone`: `DetailTable` (and so a `FoldRow`'s opened table) draws a toned value in
  `TONE_TEXT[tone]` with `data-tone` on its cell, and links inside it take the same colour, so the table reads at a
  glance like the row's result badges. A row without a tone renders unchanged. Migration: an app that wraps each value
  in `<span className={TONE_TEXT[tone]}>` passes `tone` on the row instead.
- `DialogHeader sticky` (#1576), the mirror of `DialogFooter sticky`: a long details dialog keeps its header (title,
  description, a line of facts above the title) at the top edge with a bottom border while the body scrolls, and the
  content's close button stays above it at the same corner, in every size (`lg` included) and at both close button
  sizes. Migration: an app with `sticky -top-6 -mx-6 -mt-6 border-b bg-popover px-6 …` on `DialogHeader` replaces
  them with `sticky`.
- `TabBar` takes `linkComponent` (#1575), exported type `TabBarLinkComponent`: every tab renders through it (a
  router's link such as `next/link`) with `href`, `className`, `data-tab`, `data-size` and `aria-current`, so a tab
  click in a Next.js App Router app is a client navigation instead of a full document load. Without it the tabs stay
  plain `a` links, unchanged.

## 0.43.0

- `Button` sizes `touch-compact` and `icon-touch-compact`, `SelectTrigger size="touch-compact"` (#1536): the 44 px
  touch target below `md` and the theme's 28 px control from `md` up (`touch-compact` pads like `touch` on a phone
  and like `default` on a desktop). `AlertDialogAction` and `AlertDialogCancel` take them through their `size`. An
  app drops its `size="touch" className="md:h-7 md:px-2.5"`, `size="icon-touch" className="md:size-7"` and
  `SelectTrigger size="touch" className="md:h-7"` overrides.

## 0.42.0

- `TableSortHead`, `sortRows` and `nextSortDirection` (#1528): a sortable column header for `Table`, a ghost button
  with the column's name and a chevron for its direction (muted up-down while unsorted), `aria-sort` on the sorted
  `<th>` only, hidden text announcing what a press does (`label`, English defaults in
  `notionMessages.en.tableSortHead`), a none → descending → ascending → none cycle or a two-state one, and
  `align="end"` for a right-aligned column. `sortRows` sorts rows in memory, stable in both directions, empty values
  last. An app drops its own header button, indicator and `aria-sort`.
- `TableViewSettings` (#1529): a table's view settings, as Notion's "Properties" menu. A ghost icon button for the
  table's toolbar opens a panel with one switch per column, the shown columns first under "Hide all", the hidden
  ones under "Show all"; `canHide: false` keeps a column on with its switch disabled; `canReorder` adds drag handles
  (and keyboard moves) to the shown columns. `applyColumnVisibility` picks and orders the column definitions, and
  `useTableColumns` keeps the visibility and order in the app's own store. An app's own column menu can go.

## 0.41.1

- `ListEntry` (#1520): in a linked row whose right column is one line (controls with no status, a status alone, or
  `sideLayout="inline"`), the arrow shares the column's vertical middle, so an icon button beside it (24 px on a
  desktop, its 44 px touch target on a phone) stands level with the arrow. A status stacked over controls keeps the
  arrow on the status's (the title's) line. An app's `[data-slot="list-entry-side"] { align-items: center }`
  override can go.

## 0.41.0

- `DialogContent size="form"` and `DialogFooter sticky` (#1515): a create or edit form in a dialog is `max-w-2xl`
  (672 px) from `md`, `max-w-lg` from `sm`, full width inside the 1 rem gutter on a phone, its height by content up
  to the viewport's gutter and then scrolling inside. `sticky` keeps the footer (Cancel, primary) at the dialog's
  bottom edge with a top border while the fields scroll; on a phone the buttons stay full width, primary on top.
- Migration: an app with `size="wide"` plus `max-h-[calc(100dvh-2rem)] overflow-y-auto` on `DialogContent` and
  `sticky -bottom-6 -mx-6 -mb-6 border-t border-border bg-popover px-6 py-4` on `DialogFooter` replaces them with
  `size="form"` and `sticky`.

## 0.40.0

- `Checkbox` indeterminate state (#1514): `checked="indeterminate"` draws the filled `primary` box of `checked` with a
  minus sign (lucide `MinusIcon`) instead of an outlined tick, so a "some selected" group box reads as mixed
  (WAI-ARIA tri-state checkbox, `aria-checked="mixed"`). The icon follows Radix's `data-state`, controlled or not. An
  app drops its own indeterminate checkbox override.

## 0.39.0

- `DatePicker` and `DateTimePicker` (#1509): a day (`YYYY-MM-DD`) or a local date-time (`YYYY-MM-DDTHH:mm`, core's
  `LocalDateTime`) picked from the theme's calendar instead of the browser's native inputs. A trigger with the `Input`
  look shows the value in the app's `locale` and the `timeZone` as a muted suffix; the `Popover` holds a month `grid`
  driven by the keyboard (arrows, Page Up/Down, Shift for years, Home/End, Enter, Escape; WAI-ARIA date picker
  pattern), days outside `min` / `max` disabled, today marked in `timeZone`; `DateTimePicker` adds hours and minutes
  (`minuteStep`) and a Done button. `name` adds a hidden input for a server action form; 44 px touch targets below
  `md`; English copy in `notionMessages.en.datePicker`, replaced through `messages`. An app drops its styled native
  date and time inputs.

- `ListEntry` and `FoldRow` `sideLayout` (#1508): `"inline"` puts the row's state left of its controls on one line
  (the status, then the inline control and the menu), right-aligned and wrapping when the line runs out of room, in
  place of the state over the controls. `FoldRow` applies it from `md` up (below `md` its column is already one line
  under the summary); `ListEntry` keeps the full-width column for a `data-row-wide` control and, on a phone, wraps the
  line under the identity with the same 44 px targets. The default, `"stack"`, is unchanged. The column carries
  `data-side-layout`; the type is exported as `SideLayout`. An app drops its own `data-slot` overrides for a one-line
  right column.

## 0.38.0

- `HelpTooltip` (#1503): a field's "?" hint, a ghost icon button whose tooltip opens on hover, focus, click and tap,
  closes on Escape, a press outside, blur and pointer leave, and is the 44 px touch target below `md`. A click opens
  rather than toggles, so a press during which hover opened the tooltip no longer ends with it closed (Radix's
  trigger closes on every click). The hint is also rendered hidden under `hintId` for the field's `aria-describedby`;
  `label` (English default "Help", `notionMessages.en.helpTooltip.label`) names the button. An app drops its own "?"
  component.

## 0.37.1

- `RowActionsMenu` (#1502): the confirmation dialog's Cancel and confirm buttons are the 44 px touch target below `md`
  (`max-md:h-touch-target`), like the menu's items; a desktop keeps the compact 28 px buttons.

## 0.37.0

- `FoldRow` (#1495): `align="start"` lines the bar up with the summary's first line: the chevron sits on that line
  (in a box one line of `ui` text high, `data-slot="fold-row-chevron"`) and the right column is top-aligned, the
  status on the first line and the actions under it. The default (`center`) keeps the centred bar. An app drops its
  local `[data-slot=fold-row-summary]:items-start` and chevron margin overrides.
- `ListEntry` (#1497): the identity and the right column align to the top (`items-start`), so with a multi-line
  identity (a title with detail lines, chips, a time) the state stands on the title's line and the controls under it,
  instead of floating in the middle of the row; the arrow of a linked row sits on the title's line. Single-line rows
  look as before; on a phone the column still wraps under the identity.

## 0.36.0

- `RowActionsMenu` (#1492): a destructive `onSelect` may return a promise (a server action); with `confirm` the
  dialog stays open while it is pending, both buttons disabled and the confirm button showing `confirm.pendingLabel`
  ("Deleting…"), closes when it resolves and stays open when it rejects. `RowMenuAction.opensDialog` leaves focus to
  the app's own dialog when the menu closes, and `triggerRef` reaches the menu button so that dialog can return focus
  to it. Below `md` every item is the 44 px touch target; `id` on an action renders as `data-row-action` for browser
  tests.
- `ResultBadge` (#1493): every other `span` prop (`data-*`, `id`, ARIA) reaches the badge, so an app marks a badge
  with what it shows (`data-read-status="ok"`) without wrapping it. The theme's `data-slot`, `data-tone`,
  `data-color` and `data-spinning` stay the theme's.

## 0.35.0

- `RowActionsMenu` (#1486): a row's overflow menu. An icon-only "More actions" button (`label` for the app's words)
  opens a `DropdownMenu` of `actions`; `destructiveAction` is last, after a separator, in the danger tone, and with
  `confirm` opens an `AlertDialog` first and runs only on the destructive confirm, focus returning to the button.
- `ListEntry` (#1486): a `menu` slot at the end of the actions line; the inline control and the menu button stay on
  one line, each at least 44 px on a phone. The docs state the rules: at most one control inline, the rest in the
  menu (a row with a single action keeps it inline); each fact once (a switch is its own state, a `ResultBadge` its own
  icon). The phone's 44 px rule no longer stretches a switch's track into a blob: a `Switch size="touch"` keeps its
  square beside the menu.
- Migration: an app that built its own row overflow menu replaces it with `menu={<RowActionsMenu … />}`.

## 0.34.0

- `ListEntry` (#1481): a list row with an identity and a right column. `title` and `details` (the lines under it) on
  the left; `status` at the top of the right column and `actions` under it. With `href` (and `linkComponent` for a
  router's link) the title's link is stretched over the whole row with an arrow beside the column, which never wraps
  alone; the column stays above the link. Below `md` the column wraps under the identity, right-aligned, with 44 px
  controls. A control marked `data-row-wide` makes the column take the full row width, its lines starting on the left.
  `ListRow` is unchanged.
- `ResultBadge` (#1481): a result as a filled tag in its tone's colour (`TONE_COLORS`), the tone's icon
  (`RESULT_BADGE_ICONS`, overridable with `icon`) and always a word; `isSpinning` spins the icon
  (`motion-safe:animate-spin`) for a run in progress.
- Migration: an app that built its own list row with a state/actions column and a stretched title link, or its own
  result badge on the tones, replaces them with `ListEntry` and `ResultBadge`.
- `Badge` (#1482): a badge given a palette `color` renders `data-color="<color>"` next to its `data-variant`, the way
  `Status` names its colour, so a browser test checks a filled tag with `[data-color=red]` as it checks a status.
  `color="none"` or no colour sets nothing; an app's own `data-color` still wins.
- Migration: an app that added its own `data-tone` or `data-color` to its badges to test their colour drops it.

## 0.33.0

- `DialogContent` and `SheetContent` (#1476): on open they focus the first form field (`input` other than hidden,
  `select`, `textarea`, `[role=combobox]`, not disabled) instead of the first focusable element, so a dialog whose
  first focusable is a help `TooltipTrigger` opens with no tooltip over the form. With no field Radix's default focus
  stays; an app's own `onOpenAutoFocus` runs first and keeps control when it prevents the default.
- Migration: an app that focused the first field itself in `onOpenAutoFocus` (to keep a tooltip shut) drops the
  handler.
- `TabBar` (#1477): when the tabs overflow the strip (a phone), the strip scrolls itself, never the page, so the
  current tab is whole on load (a deep link to a late tab) and whenever `current` changes, with a fade's width of room
  so no fade covers it; nothing moves when it is already in view. Each edge that hides tabs fades out (a static 32 px
  mask) and is marked on the nav with `data-overflow-start` / `data-overflow-end`, so a tab cut at the edge reads as a
  scrollable list. `TabBar` is now a client component; its props are unchanged.
- Migration: an app that scrolled the current tab into view itself, or drew its own edge fade, drops that code.

## 0.32.0

- `FoldRow` (#1463): the bar and its opened content share one 8 px horizontal inset. The summary is padded `px-2`
  (was `px-1`), the opened content `px-2 py-3` (was `p-3`), so the chevron and the details table start at the same x;
  the actions keep the same inset on the bar's right (`pr-2`, was `pr-1`). `isInset` content starts under the title
  at the new inset (`py-2 pr-2 pl-8`, was `py-2 pr-1 pl-6`).
- Migration: an app that aligned the row itself
  (`[&_[data-slot=fold-row-summary]]:px-2 [&_[data-slot=fold-row-content]]:px-2` on the row) drops the override.
- `FoldRow` (#1471): the right column of a row with `actions` spans the summary's full height and lights with it as one
  box, open or hovered, however many lines the summary wraps to (it used to stop under the control). A new `status`
  prop draws a status above the actions in that column (`data-slot="fold-row-status"`; a status alone draws the
  column too); the actions sit in `data-slot="fold-row-action-list"`. Below `md` the column falls under the summary
  and each action is at least 44 px. With a column, the row is a grid and the opened content is the details' sibling
  under the whole bar (shown while the row is open), so find-in-page no longer opens a closed row with actions.
- Migration: an app that wrapped `FoldRow` to put a status above its action and light both as one box passes
  `status` and `actions` instead and drops the wrapper. Selectors that looked for `fold-row-content` inside the
  `<details>` of a row with actions look in `fold-row-with-actions` instead.

## 0.31.0

- `PageLayout`: a screen inside the app shell, its `PageHeader` (the `header` prop takes the same props) and then its
  sections in one grid with the theme's 16 px spacing (`gap-4`, `min-w-0` so a wide table scrolls inside its card).
  `width="full"` (default) takes the content area's width, `width="content"` caps a reading page at 48 rem
  (`max-w-3xl`) and centres it. `data-slot="page-layout"`, `data-width`.
- Migration: an app with its own page wrapper (`<div className="grid w-full min-w-0 gap-4"><PageHeader {...header} />
  {children}</div>`) replaces it with `<PageLayout header={header}>{children}</PageLayout>`; a test that every page
  uses the wrapper can look for `data-slot="page-layout"` instead.

## 0.30.1

- A modal's overlay leaves together with its content: `Dialog` and `AlertDialog` overlays fade out in 200 ms like their
  content, the `Sheet` overlay in 300 ms like its panel. Radix portals the overlay and the content separately and
  unmounts each when its own exit animation ends; the overlay used the animation's shorter default, so a dialog
  reopened in the gap (a quick Cancel, then the same trigger) got a new overlay portalled after the still-mounted
  content, on the same z-index. The overlay then covered the dialog and swallowed every click on its buttons.
- `DocumentViewer`'s title keeps its 24 px line height: since tailwind-merge 3.7.1 the dialog title's `leading-none`
  is no longer dropped by `text-base`, so the viewer sets `leading-normal` itself.
- Migration: none.

## 0.30.0

- Touch-sized `Switch`: `size="touch"` makes the switch a 44 × 44 square (the `touch-target` token, `data-size="touch"`)
  that draws the same 26 × 16 track and 12 px thumb inside it, the focus ring on the track. Negative margins keep the
  switch's place in the layout at the track's size, so a row does not grow; a phone taps the whole square. One
  breakpoint class brings the plain switch back on a desktop (`className="md:m-0 md:h-4 md:w-[26px]"`).
- Migration: none; the default and `sm` sizes render the same markup as before.

## 0.29.1

- The loading states' counter script (`LaunchScreen`, `TopLoadingBar`, and through them `RouteLoading`) is drawn only
  in the server's HTML, where the browser runs it, and kept while React hydrates it. A render that starts on the
  client (a loading state shown by a client-side navigation) draws no `<script>`: React never runs one it creates,
  and in development it logged "Encountered a script tag while rendering React component" on every such navigation.
  - Migrate: nothing. The counter still moves on a page load and, as before, stays put on a client-side navigation.

## 0.29.0

- Touch-sized `TabBar`: `size="touch"` draws every tab link at least the touch target (44 x 44 px, `h-touch-target
  min-w-touch-target`, padded `px-3`, `data-size="touch"`) for a phone view, and `tabClassName` is added to every link
  after the size, so one breakpoint class brings the pointer size back on a desktop
  (`tabClassName="md:h-control-height md:min-w-0"`). The bar already scrolls sideways inside itself.
- Migration: none; the default size renders the same markup as before.

## 0.28.0

- A grip that shows on hover (#1353): `SortableHandle reveal="hover"` (default `"always"`) hides the grip under a fine
  pointer until its row is hovered, has focus within or is lifted (`data-dragging`); a touch screen always shows it.
  Only the opacity changes, so the grip keeps its tab stop and keyboard and mouse drags work unchanged; the fade is
  dropped under reduced motion. Every `SortableItem` now carries `group/sortable-item`; the handle carries
  `data-reveal`.
- Migration: none; the default keeps every grip visible. An app that composes the reveal itself (`group/<name>` on the
  row, `pointer-fine:opacity-0` and the `group-hover`, `group-focus-within`, `group-data-dragging` variants on the
  handle) can drop its classes for `reveal="hover"`.

## 0.27.0

- Sticky group heading for `List` (#1350): `ListGroup` and `ListGroupHeading`, a run of rows under a heading that sticks
  at the top of its scroll container while the rows pass under it and is pushed away by the next group's heading. The
  group holds the side room the heading bleeds over, so the heading spans the scrollport; the heading is
  `text-ui-medium` on `background` with a `border` line under it (`surface="tinted"`: `secondary` with a `background`
  line), 40 px high, and every `ListItem` in the group stops below it when scrolled into view. `asChild` keeps the
  app's `section` and `h3`; `LIST_CLASSES.group`, `groupHeading`, `tintedGroupHeading` give the classes to a group the
  app renders itself.
- Migration: none; no existing component changes. An app that composes the heading from tokens (`sticky top-0 z-10
  -mx-2 px-4 py-2 bg-background border-b`, `scroll-mt-10` on each item) can move to `ListGroup`; its scroll container
  drops its own padding.

## 0.26.0

- `DetailTable` is laid out fixed at its container's width (`table-fixed`, #1349): a long unbreakable value (a
  `DocumentRow`'s title, a row of buttons) wraps or shortens inside its cell instead of widening the table past its
  column, e.g. under an `AsidePanel` beside it. A table that already fitted looks the same.
- `DetailTable` stacks each label above its value by its own width, not the window's: a frame (`data-slot=
  "detail-table-frame"`, a `@container`) narrower than 28rem stacks (a phone, or a column beside an `AsidePanel`),
  where before only a window under 640 px did. The table now sits inside that frame.
- `DocumentRow details` (optional): what else the app says about a document (kind, source, the day it was added),
  shown after the size in the row's wrapping line, so on a narrow row it moves under the title; `actions` keeps only
  the buttons, which always show whole.
- Migration: none. An app that put a document's facts into `actions` moves them to `details`; a selector that
  expected `detail-table` as the outermost element looks one level deeper.

## 0.25.0

- `Prose`: the text styles of a long read the app does not draw itself (Markdown rendered to HTML, a documentation
  article): headings, paragraphs, lists, links, inline code and code blocks, quotes, rules and tables on the theme's
  tokens, with one rhythm between blocks. `asChild` keeps the app's element; `PROSE_CLASSES` gives the classes to a
  wrapper the app styles itself.
- Migration: none; no existing component changes.

## 0.24.0

- `CopyButton`: one value to the clipboard, a `secondary` button with a copy icon that says "Copied" (with a tick) for
  two seconds once the browser took the text, announced politely; a refused write leaves it as it was. Its words are
  props (`label`, `copiedLabel`), English by default (`notionMessages.en.copy`); `onCopied` tells the app.
- Migration: none; no existing component changes.

## 0.23.0

- List density (#1341): `List`, `ListItem` and `ListRow`, a list of rows that is `compact` (tight rows, no line
  between them, the default) or `roomy` (a quiet `border` line between rows and one more 4 px step around each), by
  `data-density` on `<html>`, a page or a section, or `density` on the list. They read theme-kit 0.1.10's
  `--list-row-y`, `--list-item-y`, `--list-divider-width`. `List surface="tinted"` draws the line in the page's
  `background` on a grey card, where the dark scheme's `border` is the card's own grey. `ListItem asChild` and
  `ListRow asChild` keep the app's element; `LIST_CLASSES` gives the same classes to a list the app renders itself (a
  `SortableList`).
- Migration: none; no existing component changes. An app with its own roomy list classes (`divide-y divide-border` on
  the list, `py-1` on each item, `py-2` on each row) can move to `List` and set `data-density="roomy"`.

## 0.22.0

- Smooth resize drags over a large `SidePanel` (#1326):
  - `page.css` registers `--side-panel-width` with `@property … inherits: false`. A change of the panel's width no
    longer restyles every element inside it: an adopting app measured ~1.3 s of style recalculation per 40-step drag
    over ~460 rows before, ~30 ms after. The layout is unchanged.
  - `ResizeHandle liveVariable` (optional): during a drag the handle writes the width to that CSS variable on the
    `controls` element and to its own `aria-valuenow`, and calls `onChange` and `onCommit` once, on release. The
    screen no longer re-renders on every pointer move. Keys and a double click are unchanged; without the prop the
    handle behaves as before.
  - `SIDE_PANEL_WIDTH_VARIABLE` (`"--side-panel-width"`) names the panel's variable for `liveVariable`.
- Migration: none required. An app that writes the variable on the panel itself during a drag and keeps the width in
  `onCommit` can drop that code and pass `liveVariable={SIDE_PANEL_WIDTH_VARIABLE}`.

## 0.21.1

- Modal surfaces on `popover` (#1310): `DialogContent`, `AlertDialogContent` and `SheetContent` (so `CommandDialog`
  and `SheetMenu` too) paint with `bg-popover text-popover-foreground` instead of `bg-background`. In the dark theme a
  dialog is now `#252525` over the `#191919` page, a raised surface that stands out behind the overlay, as Notion's
  own modals do; light mode is unchanged (both are `#ffffff`). The full-screen `DocumentViewer` stays on
  `background`.
- Migration: none. An app that passed `className="bg-popover text-popover-foreground"` to work around it can drop it.

## 0.21.0

- `SidePanel footer` (#1312): an optional strip pinned below the scrolling content, with a top border
  (`data-slot="side-panel-footer"`), for an action that belongs to the panel's foot; it is hidden with the panel.
  Without `footer` the markup is unchanged. New optional prop only.
- Migration: none.

## 0.20.0

- `ResizeHandle` (#1311): a vertical handle on a column's right edge that a pointer drags, or the keyboard steps, to set
  the column's width within `min` and `max`; a double click restores `defaultValue`. A focusable `separator`
  (`aria-controls`, `aria-valuenow/min/max`) that takes no width of its own and shows `ring` while hovered, focused or
  dragged; hidden phone-wide. `onChange` on every width, `onCommit` when a drag, key or reset ends. `RESIZE_HANDLE_STEP` is
  exported beside it, and `clampSize` from a plain module, so a Server Component can read a kept width with it.
- `SidePanel width` (#1311): optional pixel width on a wide screen; phone-wide `beside` and `list` still cover the canvas.
  New optional prop only.
- Migration: none.

## 0.19.0

- `sft-bridge.css` re-points `@softure-ai/ui`'s `--sft-*` tokens everywhere, not only inside a `PageFrame`: on
  `:root`, `.light`, `.dark` and `[data-theme]` as well, outside any `@layer`, so a ui component (a chat screen, a
  card, a form) in the app shell or in a `.dark` band takes the Notion colours, fonts, radii and shadows. Same API and
  imports. Visible change: ui components outside a frame that showed ui's default look now show the theme's; an app
  that wants a token of its own writes its `--sft-*` rule after the import (#1260).

## 0.18.0

- `DocumentViewer`, `DocumentList`, `DocumentRow` (#1256): documents shown inside the page, never in a new browser
  window. `DocumentViewer` is a full-screen `Dialog` (title, page count, zoom 50 % to 300 % of the fitted width, a
  44 px close button below the safe area) that draws a PDF's pages into canvases with pdf.js or shows an image, from a
  `Blob` (offline) or a URL; a broken file, a failed fetch or another type shows a message. `DocumentRow` draws one
  document of a `DocumentList`: an icon by type, the title as a touch-sized open button, the size, an "available
  offline" mark and optional actions. `getDocumentKind`, `DOCUMENT_ZOOM_STEPS`, `loadPdfjsEngine` (pdf.js, loaded
  once on first use, its worker code run on the main thread: no worker URL to configure) and the `PdfEngine`
  interface for another engine. Copy in `notionMessages.en.document`.
- New dependency: `pdfjs-dist` (Apache-2.0), imported only when a PDF opens.
- Migration: none.

## 0.17.0

- `AsidePanelProvider keepsSidebarOpen`: the left `Sidebar` and the right `AsidePanel` stay open together on a wide
  screen, each with its own state: opening the panel (or a panel kept open on load) never folds the sidebar, and
  opening the sidebar (its trigger, Ctrl+B, `AsidePanelSidebarOpener`) never closes the panel; `useAsidePanel()
  .isSidebarFolded` follows the sidebar alone. New optional prop only; without it, one side panel at a time as before
  (#1254).

## 0.16.2

- `SelectTrigger` shrinks to its cell: `min-w-0 max-w-full` on the trigger and `min-w-0` on its value, so a long
  option label in a narrow `FormGrid` column (a flex or grid item whose minimum width was its text) is clipped inside
  the field instead of pushing the control past the cell's edge. Same API; a trigger with room keeps its size.

## 0.16.1

- `FoldRow actions` sit inside the row's bar: the summary's background now runs under them when the row is open or
  hovered (hovering the actions lights the bar too), with the controls at its right end, instead of a separate
  column beside a shorter bar. They stay outside the `<summary>`, so a click still never folds the row. Same API.

## 0.16.0

- `FoldRow isOpenInitially`: renders the row open (`<details open>`), so a page can open the row its address points at (a
  `?item=` link, a tab inside the row that lives in the address). Only the first render reads it; the native element
  keeps its own state afterwards. New optional prop only.

## 0.15.0

- Form controls that line up: `FileInput`, a compact file picker for a form row (a button at the 28 px height of
  `Input` and the default `SelectTrigger`, the chosen file's name beside it, copy in `notionMessages.en.fileInput`
  replaced through `messages`; the native input stays focusable and labelled by `FieldLabel htmlFor`), instead of the
  browser's own English "Choose File" inside `Input type="file"`; and `FormGrid`, fields side by side (`columns` 1–3,
  `rows` per field) whose label, control and hint share rows across the columns through CSS subgrid. The README states
  the form rule: controls at their default size, all 28 px. New exports only.

## 0.14.0

- `FoldRow actions`: controls on the row's right (a delete button, a menu), rendered beside the `<details>` instead of
  inside its `<summary>`, so clicking one never folds the row; shown open or closed, centred on the summary's first
  line (row height, or the touch target at `size="touch"`). With `actions` the row is wrapped in
  `data-slot="fold-row-with-actions"`, which carries the bottom border. New optional prop only.

## 0.13.0

- `AsidePanel` follow-ups (#1075): `AsidePanelToggle icon` (a `LucideIcon` drawn in both states, for a panel that
  holds one tool its users know by its icon); the wide-screen `aside` carries `max-md:hidden`, so a phone served the
  server HTML with a kept open panel no longer paints it until hydration swaps in the sheet (an app's
  `contents max-md:hidden` wrapper can go); the toggle, the width switch and the sidebar opener set `title` from
  their labels, so they show a hover hint; `AsidePanel description` adds one line under the phone sheet's title.
  New optional props only.

## 0.12.0

- A panel slid in from the right of the app shell (#1044): `AsidePanelProvider` (replaces `SidebarProvider`, keeps
  one side panel open at a time: the left sidebar folds while the panel is open on a wide screen), `AsidePanelToggle`
  (fixed top-right, `aria-expanded`/`aria-controls`, `outline` closed and `secondary` open), `AsidePanel` (an `aside`
  beside the content at two fifths or half the shell, a width switch, Escape and focus; a right `Sheet` on a phone,
  opened for the page only), `AsidePanelSidebarOpener` (brings the sidebar back and closes the panel),
  `useAsidePanel` and `isOverlayOpen(root)`. Kept state through `initialState` and `save(state)`; a failed save keeps
  the choice and reaches `onSaveError`; `isHidden` for screens with no panel. Copy in `notionMessages.en.asidePanel`.
  New exports only.

## 0.11.1

- `tabsListVariants` can be called from a Server Component (#1008): the class builder of `TabsList` moved out of the
  `"use client"` tabs module into the plain `ui/tabs-variants.ts`, so the root export is the function itself, not a
  client reference. Same API and classes. The theme contract no longer exempts it.
- `formatFileSize` can be called from a Server Component (#1005): it moved out of the `"use client"` upload module
  into a plain one, so the root export is the function itself, not a client reference. An app that wrapped it in a
  client component to render a size can call it directly again. The theme contract now checks that a client module
  exports only components and hooks.

## 0.11.0

- An upload control (#950): `UploadField` (a labelled area whose touch-sized button opens the native file picker,
  `accept`/`multiple`/`capture` passed through, with dropping on wide screens), `UploadList` and `UploadItem` (one row
  per file: name, size by locale, a `Status` word for `queued`, `uploading`, `paused`, `done` or `failed`, a
  determinate `Progress`, the error and Retry, Pause, Resume and Remove buttons by callback), and `formatFileSize`.
  Controlled and transport-free: the app or its upload transport owns the items. Copy in `notionMessages.en.upload`,
  replaced through `messages`. New exports only.
- `DialogFooter showCloseButton` renders its close button before `children` (#921): with a confirm button in
  `children`, cancel sits left of confirm from `sm` and below it on a phone (`flex-col-reverse`), the order of
  `AlertDialogFooter`. Before, the close button came last. The button already had `type="button"` (from Radix
  `DialogClose`), so in a form dialog it closes the dialog without submitting the form; a test now guards that.
  An app that wants another order places its own `DialogClose`.
- A thin top loading bar for wide screens (#923): `TopLoadingBar` is a 2 px, square `Progress` fixed to the top edge
  on a transparent track, `pointer-events-none`, so the page stays usable while a route loads; driven by the pwa
  counter (`buildLaunchProgressScript({ rootSlot: "top-loading-bar" })`) or indeterminate. `RouteLoading` streams it
  with `LaunchScreen` and lets CSS pick: the launch screen below `md` or in an installed app, the bar in a wide browser
  tab, so `app/loading.tsx` needs no request reading and pages stay static.
- `Progress` without a `value` is indeterminate: a third of the track slides across it (still, full and half-opaque
  with reduced motion). Before, it drew an empty track. With a value it draws as before; its indicator carries the
  indeterminate classes under `data-[state=indeterminate]:`.

## 0.10.3

- Dialog sizes for a popup: `DialogContent size` gains `"lg"` and `"sm"`. `lg` is the standard popup, centred with a
  quarter of the viewport free on every side from `lg` (`lg:max-w-1/2 lg:h-1/2 lg:min-h-96`), three quarters of it
  from `sm` and the 1 rem gutter on a phone, a fixed height whose content scrolls in a column. `sm` is a small popup
  for little data: `max-w-md`, its height by content up to `calc(100dvh-2rem)`, then scrolling. `default` and
  `wide` render the same classes.

## 0.10.2

- A wide dialog (#902): `DialogContent` gains `size` (`"default"` or `"wide"`). `wide` is half the viewport from
  `lg` (`lg:max-w-1/2`), `max-w-lg` between `sm` and `lg`, and keeps the 1 rem gutter on phones. Default dialogs
  render the same classes.
- `DialogFooter showCloseButton` takes its text from the message layer (#903): `closeLabel`, defaulting to
  `notionMessages.en.dialog.close`, replaces the literal "Close".
- A folding timeline entry (#907): `TimelineItem` gains `fold` (`{ isOpen?, isOpenInitially?, onOpenChange? }`, type
  `TimelineItemFold`). The body becomes a disclosure button (`aria-expanded`, `aria-controls`, a turning chevron), at
  least the touch target high, that shows and hides the entry's `children`; `fold` and `onSelect` exclude each other.
  `FoldRow` gains `size="touch"`: the summary is at least 44 px high (`min-h-touch-target`). Defaults render the
  same classes (`min-h-row-height` moves to the end of the summary's class list).
- A scrollable tab strip (#908): `TabsList` (and `tabsListVariants`) gains `scrollable`. The list keeps to its
  container's width, scrolls sideways, keeps each trigger at its own width (and room under the line variant's
  underline), and scrolls the active tab into the middle when it changes; the `Tabs` root takes
  `has-data-[scrollable=true]:min-w-0`, so a grid or flex parent no longer widens to the tabs. `ScrollArea` gains
  `scrollbars` (`"vertical"`, `"horizontal"` or `"both"`).
- `LaunchScreen` (#911): an installed app's icon, name, progress bar and percentage on the theme's background while
  its first page loads, streamed from `app/loading.tsx`; `@softure-ai/pwa`'s `buildLaunchProgressScript()` moves it.

## 0.10.1

- The content of 0.10.0, which was never published: its release stopped at the gates (ESLint ran out of memory in
  `release.yml`) before publishing, and a tag is never moved.

## 0.10.0

- Touch sizes for menus, tabs, accordion and dialog close (#880), the rest of #859. `DropdownMenuContent` gains
  `size` (`"default"` or `"touch"`) and so do `DropdownMenuItem`, `DropdownMenuCheckboxItem`, `DropdownMenuRadioItem`
  and `DropdownMenuSubTrigger`: a touch menu draws every row at least 44 px high (`min-h-touch-target`), and a row's
  own `size` wins over its menu's. `TabsList` (and `tabsListVariants`) gains `size`: a touch list drops its fixed
  36 px height and its triggers are at least 44 × 44 (`min-h-touch-target min-w-touch-target`); `TabsTrigger size`
  wins over the list's. `AccordionTrigger` gains `size="touch"` (`min-h-touch-target`). `DialogContent` gains
  `closeButtonSize="touch"`: the close button is 44 × 44 (`size-touch-target`) around the same icon. Defaults render
  as before. An app that wrote `min-h-touch-target min-w-touch-target` on these controls replaces it with the size.
- `MiniProgress` (#871): a compact bar with its figure inside, for a table cell or a tile. A 20 px `primary/12` track
  that takes the cell's width (at least 64 px), filled in `primary` (`link` in dark) or a `tone`'s colour; `value`
  0–100 clamped, `label` (default: the rounded percent) drawn in `foreground` on the track and in `background` clipped
  to the fill, AA on both in both schemes, truncated with an ellipsis in a narrow cell. A string label is the bar's
  `aria-valuetext`. An app that put a figure in a fixed-width span next to `Progress` (`flex gap-2` + `w-16` +
  `Progress`) swaps the pair for one `MiniProgress` and drops the widths.
- `UpdatePrompt` (#872): the offer to reload into a new build, for an installed app on `@softure-ai/pwa`. A floating
  `Alert` at the bottom of the screen inside the safe-area insets, with a reload `Button` at the touch height (`md:h-7`
  on a desktop); a polite `status`, drawn only while `open`. The copy is props, keyed like `pwaMessages.en.update`:
  `<UpdatePrompt open={isUpdateReady} onReload={activate} {...messages.update} />`.
- `InstallBar` (#873): the offer to install the app on a phone, for an app on `@softure-ai/pwa`. A floating `Alert`
  like `UpdatePrompt`, with the browser's install button (`offer="browser_prompt"`) or the two iOS steps, Share then
  Add to Home Screen (`offer="ios_steps"`), and a labelled close button, both at the touch size on a phone; nothing for
  `offer="none"`. The copy is props, keyed like `pwaMessages.en.install`:
  `<InstallBar offer={offer} onInstall={() => void install()} onClose={close} {...messages.install} />`.

## 0.9.0

- `Badge` and `Status` in a narrow container (#864): a badge is capped at its container's width (`max-w-full`), so a
  long word no longer runs past a card's edge. `Status` puts its word in a `<span data-slot="status-label"
  class="min-w-0 truncate">`: the word, not the icon, shrinks and ends in an ellipsis, and the badge's `title` is the
  full word when it is a string or a number (a new optional `title` prop sets it for any other node or overrides it).
  A plain `Badge` clips its text at the end (`justify-center-safe`, so a cut text keeps its start); an app that wants
  an ellipsis there wraps the text in `<span className="min-w-0 truncate">`. A badge whose text fits looks as before.
  An app drops its `max-w-full` on `Badge`/`Status` and its own truncating span inside `Status`; a selector that read
  `Status`'s text still finds it, now inside `status-label`.
- `SheetMenu`, `SheetMenuItem` and `SheetMenuButton` (#858): navigation rows for a side `Sheet` (a phone's drawer)
  that need no `SidebarProvider`. A row is full width, icon and label left-aligned in `foreground` (`text-ui`), 44 px
  tall on a phone and 34 px from `md`, hovered, pressed and active in `accent` like the sidebar's rows, `disabled`
  dimmed; `asChild` renders a link, `SheetClose asChild` around it closes the drawer. The README shows the drawer
  recipe: `showCloseButton={false}`, a ghost close `Button` in the `SheetHeader` row, the foot rows in a `SheetFooter`
  with `border-t`. An app that laid out ghost `Button`s as rows (`size="lg" className="min-h-touch-target w-full
  justify-start text-ui text-foreground"`) wraps them in `SheetMenu` / `SheetMenuItem`, swaps each `Button` for
  `SheetMenuButton` and drops those classes.
- Touch sizes (#859): the controls a phone view taps most reach the `touch-target` token (44 px). `Button` gains the
  sizes `touch` (`h-touch-target px-3`, the icon side padded like `lg`) and `icon-touch` (`size-touch-target`);
  `SelectTrigger` gains `size="touch"` (`h-touch-target`); `SelectContent` and `SelectItem` gain `size` (`"default"` or
  `"touch"`): a touch list draws every item at least 44 px high (`min-h-touch-target`), and an item's own `size` wins
  over its list's. The heights are plain classes, so a caller's breakpoint class (`md:h-7`, `md:size-7`,
  `md:min-h-7`) brings the pointer size back on a desktop. Existing sizes are unchanged. An app that used the
  workaround `min-h-touch-target min-w-touch-target` on a `Button`, `SelectTrigger` or `SelectItem` replaces it with
  the size (`size="touch"`, `size="icon-touch"`, or `size="touch"` on the `SelectContent`).

## 0.8.0

- Safe-area insets (#851): with `viewport-fit=cover` (an app installed on a phone's home screen), the parts at a
  screen edge no longer run under the notch, the status bar or the home indicator. `SheetContent` pads by the insets of
  the edges it touches (`right`: top, right, bottom; `left`: top, left, bottom; `top`: top, left, right; `bottom`:
  bottom, left, right), and its close button clears the top and right insets where the sheet touches those edges. The
  `Sidebar` on a phone keeps those insets (its sheet no longer carries `p-0`). The popper `SelectContent` caps its
  height by the inset on the side it opens towards. `PageFrame` pads by all four insets. The insets are 0 on a desktop
  and in a browser with its own bars, so nothing moves there. An app drops its `env(safe-area-inset-*)` classes on
  `SheetContent` and `SelectContent`; one that passes its own `p-*`/`pt-*`/`pb-*` to `SheetContent` replaces the inset
  on that edge and moves that padding to the sheet's children.

## 0.7.0

- `Timeline` (#838): a new composition for dated entries on one vertical rail: a marker in a palette colour with an
  optional icon, the time, title, description, badges and content, `compact` minor entries between major ones, a
  dashed rail for something missing, the body as a button (`onSelect`, `actionLabel`) and marks at the right edge
  outside it (`aside`). An app that drew a timeline from list rows with coloured left borders moves to `Timeline`.

## 0.6.0

- `FoldRow` (#832): the opened content (`fold-row-content`) is padded equally on all four sides (`p-3`, 12 px) instead
  of 24 px on the left and 4 px on the right, so a `DetailTable` sits centred under the row. `isInset` (default `false`)
  keeps the old indented look (`py-2 pr-1 pl-6`) and sets `data-inset="true"` on `fold-row-content` (`"false"` without
  it, as `StatsFold` does). New `summary` slot: a node drawn after the chevron in place of `title`, `facts` and
  `badges`; `details` and `detailsLabel` are now optional together (no table without them). An app that wants the old
  indent adds `isInset`; an app that drew rows "as `FoldRow` is" with its own markup for a custom summary or content
  passes `summary` and `children` and drops its copy of the classes. Existing calls compile unchanged.
- `Button` (#833): the `outline` hover no longer swaps the opaque `bg-background` for the translucent `bg-accent`; the
  accent is laid over the background as a gradient layer, so an outline button over a map or an image keeps its
  surface on hover (on the page it looks the same as before). A new `floating` variant is for a button that floats over
  content: opaque `bg-background` in every state, `text-foreground`, `shadow-menu` and no border, the `accent` tint on
  hover and the `accent-strong` tint while `aria-expanded="true"`, and a disabled state with muted text at full
  opacity. An app drops its `hover:bg-background hover:bg-linear-to-r hover:from-accent hover:to-accent` workaround
  and uses `variant="floating"` for map and image controls.
- `StatsFold` (#831): the content spans the heading row's full width by default, with the same left and right edges
  as the row; it was indented on the left only (`pl-6`), so a card or a full-width bar under the heading sat off-centre.
  The indented look is the new `isInset` prop (default `false`), which lines the content up with the title after the
  chevron. The content carries `data-inset="true|false"`. An app that wants the old look passes `isInset`; an app that
  undid the indent with its own class drops it.

## 0.5.0

- Needs `@softure-ai/theme-kit` `^0.1.4` (was `^0.1.3`): the version whose `softure-theme-css` writes `preflight.css`
  and the stylesheet re-exports (#795).
- `Command` (#809): `CommandDialog` passes its `title` to cmdk's `label`, so the palette's combobox is named by the
  dialog's title (it had an empty name: cmdk's `aria-labelledby` points at its hidden label and wins over an
  `aria-label` on `CommandInput`). A bare `Command` needs `label` from the app. `CommandInput` takes `children`,
  rendered after the input inside the input row (a `Kbd` "Esc" sits at its right end with no positioning), and
  `wrapperClassName`, merged into the row's classes (`h-12` for the 48 px row). An app drops its absolutely
  positioned `Kbd` beside `CommandInput` and its parent selector on `data-slot=command-input-wrapper`; a `label` it
  set on `Command` keeps working. Without the new props the classes are unchanged.
- `StatCards` (#813): a card takes an optional `icon` (a Lucide icon component, e.g. `icon: Wallet`), drawn before the
  label at 16 px with `ICON_STROKE_WIDTH` in the label's muted colour, 6 px apart, `aria-hidden`. An app that rebuilt
  the card from `Card` to show the icon goes back to `StatCards`. A card without `icon` renders as before.
- `base.css`, `preflight.css`, `maplibre.css` (#795): the kit's page stylesheets, exported by the theme as
  `@softure-ai/theme-notion/<name>.css`. Each is one `@import` of the kit's file, resolved from the theme's own dependency,
  so the app gets the kit version the theme was built against and needs no `@softure-ai/theme-kit` of its own. An app
  replaces `@softure-ai/theme-kit/` with `@softure-ai/theme-notion/` in its `globals.css` and drops a direct
  `@softure-ai/theme-kit` dependency it kept only for the CSS. The old imports keep working while the kit is hoisted.

## 0.4.0

- Server Components (#770): the package root imports from a React Server Component again. 0.3.0's `ui/item.tsx`
  created the `ItemGroup` context at module level without `"use client"`, so `next build` failed with
  `createContext is not a function` on any server page that imported from `@softure-ai/theme-notion`, even for
  server-safe parts such as `PageHeader` or `Empty`. The file is a client module now; `tests/repo/themes.test.ts`
  checks every theme so a file with a context or a component hook cannot ship without the directive. An app on 0.2.0
  moves to this version with no change of its own; an app on 0.3.0 drops any workaround that avoided the root import.
- `SortableList` covers what kept an app on its own dnd-kit wiring (#771); everything is opt-in, existing lists
  behave as before:
  - `disabled` on the list (read-only: no row lifts by touch, mouse or keyboard, rows stay clickable) and on a
    `SortableItem` (one row; wins over the list's). A disabled row carries `data-disabled` and no drag attributes; a
    disabled row's `SortableHandle` is a disabled button.
  - `group` on a `SortableItem`: a lifted row lands only among rows of its own group, by pointer and keyboard.
  - `onDragStart(id)`, `onDragEnd(id, move | null)` (every drop, `null` when the order stayed) and
    `onDragCancel(id)`; the list carries `data-sorting` while a row is lifted. The list's props no longer take the
    native HTML `onDragStart` / `onDragEnd` (dnd-kit never used native drag events).
  - `dragBy="activator"` with `SortableActivator`: the app's own element inside the row lifts it with the row's
    hold; a press elsewhere in the row does not. The keyboard picks up the focused row, which stays focusable.
  - `as="ol"`; children that are not a `SortableItem` stay in place.
  - Fix: a key pressed on a control inside a row (Enter on a button) no longer picks up the row in `row` mode.
  - Migration for an app with its own `DndContext` / `useSortable`: render `SortableList` (`as="ol"` for a numbered
    list, `disabled` for the read-only mode, `dragBy="activator"` with the row's button in `SortableActivator`),
    a `SortableItem` per row with `group`, and move the lift and drop side effects (hiding secondary content, a
    vibration) to `onDragStart` / `onDragEnd` / `onDragCancel` or to `group-data-[sorting]:…` classes. Drop the
    click grace timer after a drop: the click that ends a mouse drop never reaches the row. Remove the app's
    `accent-strong` / `shadow-menu` lifted classes and its `@dnd-kit/*` dependencies if nothing else uses them.

## 0.3.0

- Needs `@softure-ai/theme-kit` `^0.1.3` (was `^0.1.2`): the version whose `base.css` carries the border and outline
  colour rule (#746), which both wirings in the README import.
- Code and destructive Badge contrast (#763): inline `Code` and a destructive `Badge` with a `color` reach WCAG 2.2 AA
  (4.5:1) in light and dark; `tests/contrast.test.ts` guards the code pair.

  | Part | Light before → after | Dark before → after |
  | --- | --- | --- |
  | `Code` text: `red` → new token `code-foreground` | `#c8413d` → `#c33c39` (4.33 → 4.61 on `secondary`) | `#ea5e5b` → `#f86a66` (3.98 → 4.62 on `secondary`) |
  | `Badge variant="destructive" color="…"` text | the colour's tag text → `destructive-foreground` | `#d4d4d4` / `rgba(255, 255, 255, 0.81)` (3.98 / 4.46) → `#ffffff` on `destructive/60` |

  Lightness-only shift for the code red (OKLCH hue and chroma kept); `red` and every other part that uses it are
  unchanged. `Badge`: the `color` classes apply to every variant but `destructive` (cva `compoundVariants`, so
  `badgeVariants()` callers get it too); a destructive badge keeps its own fill and white text whatever `color` is.
  An app changes nothing, unless it styled code with `text-red` itself (move it to `text-code-foreground`) or relied
  on a colour on a destructive badge (use `variant="tag"` with the colour instead).
- Selected tab (#760): the selected pill of the default (`variant="default"`) `Tabs` list reaches WCAG 2.2 SC 1.4.11
  (3:1) against the list and the unselected tabs, in light and dark; before, the white pill on `muted` was 1.07:1 and
  the dark pill about 1.1:1. The active trigger draws an `input` border in both schemes (in dark it replaces
  `border-border`) and clips its fill to the padding box (`bg-clip-padding`), so the border sits on the list: 3.13
  against the list and 3.35 against the pill in light, 3.30 and 3.11 in dark. Fill, shadow and text colour are
  unchanged; the `line` variant keeps its underline and no border in both schemes; a focused tab still shows the
  `ring` border. No token changes. An app changes nothing, unless it restyles the active tab with its own
  `data-[state=active]:border-*` class.
- Non-text contrast (#759): control boundaries and states reach WCAG 2.2 SC 1.4.11 (3:1) against every page surface
  in light and dark; `tests/contrast.test.ts` guards the pairs. Alpha raised only, colour channels (hue) kept:

  | Token | Light before → after | Dark before → after |
  | --- | --- | --- |
  | `input` (field and select trigger border) | `rgba(15, 15, 15, 0.1)` → `rgba(15, 15, 15, 0.46)` | `rgba(255, 255, 255, 0.075)` → `rgba(255, 255, 255, 0.36)` |
  | `control-off` (switch off track, the bridge's `border-strong`) | `rgba(135, 131, 120, 0.3)` → `rgba(135, 131, 120, 0.95)` | `rgba(202, 196, 183, 0.15)` → `rgba(202, 196, 183, 0.5)` |

  Parts: the outline `Button` border and the `ButtonGroup` separator use `border` (their label identifies them, so
  they keep the old quiet weight); the dark active tab is `dark:border-border dark:bg-accent/40` (the same look as
  before); `Progress` fills in `link` in dark when `indicatorClassName` sets no fill colour, so the fill reaches 3:1
  against its track. Decorative separators (`border`, `sidebar-border`) are unchanged. An app changes: a
  `border-input` or `bg-input` of its own that only separates content (a divider, a button outline) moves to
  `border-border` / `bg-border`; its fields keep `border-input` and gain the contrast without a change.
- Fix (#746): table rows and the table footer, accordion items, default and destructive alerts, the command input,
  item media and sheets drew their borders in the text colour under Tailwind's full preflight. The rule that makes a
  border without a colour class the theme's `border` grey ships in `@softure-ai/theme-kit/base.css` (the kit's next
  release), which both wirings already import: update the kit, no other change.
- `touch-target` size (#742): `--spacing-touch-target: 44px` (Apple HIG 44 pt, WCAG 2.5.5 target size), so
  `min-h-touch-target` and `size-touch-target` give rows and controls tapped on a phone a finger-sized height next to
  the pointer sizes `control-height` 28 and `row-height` 34. No component changes height. An app that used the raw
  spacing scale for this (`min-h-11`) replaces it with `min-h-touch-target`, keeping the pointer height on desktop
  where it wants it (`min-h-touch-target md:min-h-row-height`).
- Contrast (#756): every text colour now meets WCAG 2.2 AA (4.5:1) on the surfaces the parts put it on, in light and
  dark, and the focus ring reaches 3:1; `tests/contrast.test.ts` guards each pair. Lightness-only shifts, hue and
  chroma kept:

  | Token | Light before → after | Dark before → after |
  | --- | --- | --- |
  | `muted-foreground`, `gray` | `#787774` → `#656461` | `#9b9b9b` → `#a5a5a5` |
  | `primary`, `sidebar-primary` | `#2383e2` → `#0171cf` | `#2383e2` → `#0171cf` |
  | `primary-hover` | `#0077d4` → `#0066b8` | `#0077d4` → `#0066b8` |
  | `link` (new) | `#0171cf` | `#409cfd` |
  | `destructive` | `#eb5757` → `#c63339` | `#eb5757` → `#fd6866` |
  | `ring`, `sidebar-ring` | `rgba(35, 131, 226, 0.57)` → `rgba(1, 113, 207, 0.8)` | → `rgba(64, 156, 253, 0.65)` |
  | `brown` / `orange` / `yellow` / `green` | `#9f6b53` / `#d9730d` / `#cb912f` / `#448361` → `#98644d` / `#af5a02` / `#986702` / `#3e7d5c` | unchanged |
  | `blue` / `purple` / `pink` / `red` | `#337ea9` / `#9065b0` / `#c14c8a` / `#d44c47` → `#2b77a2` / `#8a5faa` / `#ba4684` / `#c8413d` | purple `#9d68d3` → `#a974e0`, pink `#d15796` → `#dc61a0`, red `#df5452` → `#ea5e5b` |
  | `yellow-tag` | unchanged | `#89632a` → `#825c23` |

  Parts: the link variants of `Button` and `Badge` and hovered inline links (`Empty`, `Item`, `Field`) use the new
  `text-link`; `Button` destructive is `dark:bg-destructive/60` (hover `/50`) like `Badge`; `Badge` default hovers on
  `primary-hover`; tab triggers and the sidebar group label read `text-muted-foreground` instead of faded
  `text-foreground/60` and `text-sidebar-foreground/70`; the destructive `Alert` description is `text-destructive`;
  a focused destructive menu item in dark is tinted `destructive/10`. `Badge` destructive text is `text-destructive-foreground`: its
  `text-white` was never generated (the theme clears Tailwind's palette), so the label drew in the body colour. An app changes: blue text of its own
  (`text-primary` on text, a link colour) moves to `text-link`; a destructive fill of its own adds
  `dark:bg-destructive/60`; a hard-coded `#2383e2` or `#787774` moves to the token; text faded by an opacity
  modifier (`text-foreground/60`) moves to `text-muted-foreground`.
- `RadioGroup` and `RadioGroupItem` (#736): the shadcn new-york v4 `radio-group` (Radix), drawn like `checkbox`: 16 px,
  a 1.5 px `muted-foreground` border, the checked border and dot in `primary`, focus `ring-2 ring-ring`,
  `aria-invalid` like the other fields. Arrow keys move the choice. `data-slot="radio-group"`, `radio-group-item` and
  `radio-group-indicator` as in shadcn. An app that draws its own radio replaces it with
  `import { RadioGroup, RadioGroupItem } from "@softure-ai/theme-notion"`.
- Accessibility (#747): an `Item` inside an `ItemGroup` renders `role="listitem"`, so a group is a list with list
  items (axe `aria-required-children`); an `asChild` item keeps its child's role, wrap it in a `role="listitem"`
  element. The `ScrollArea` viewport takes `tabIndex={0}` and shows its focus ring on Tab (axe
  `scrollable-region-focusable`); the new `viewportProps` prop passes any viewport prop, `tabIndex: -1` included.
  Nothing to change in an app.
- `StatCard` (#739): optional `progress` (0–100, clamped) draws a 6 px bar under the figure with the package's
  `Progress`, filled in `TONE_FILL[tone]` when the card has a tone and in primary otherwise; `progressLabel` names it
  (default: `label`). Marked `data-slot="stat-card-progress"`. Cards without `progress` render as before. An app that
  rebuilt a budget card around `Progress` (e.g. "21.5 / 23.4 h") goes back to `StatCards` with `progress`.
- `Progress`: the value now reaches the Radix root, so the bar reports `aria-valuenow` and its state (it was always
  indeterminate to assistive tech before); a new optional `indicatorClassName` recolours the fill.
- Fixes (#735), class strings that sat on a neighbouring element since 0.1.0, now as in the design system and stock
  shadcn/ui new-york v4:
  - `Sidebar`: a `collapsible="none"` sidebar is again a full-height column on `bg-sidebar` (it was transparent); the
    phone sheet has no padding and no close button of its own (`p-0 [&>button]:hidden`), so it shows only the
    sidebar; the desktop gap animates its width again when the sidebar collapses.
  - `Checkbox`: the tick is 14 px (`size-3.5`) instead of lucide's 24 px default.
  - `Select`: the scroll-up arrow is 16 px (`size-4`); an item's icons and check are `muted-foreground` unless they
    carry a text colour of their own.
  - `FieldTitle`: 14 px in medium weight (`text-sm font-medium`, `items-center`), no longer `FieldLabel`'s peer and
    group markers.
  An app that overrode these classes by `className` to work around them can drop the override.
- `page.css` (#735): the design system's page base rules, `body` text at `text-sm` (14 px), `::selection` on
  `blue-tag` and `html` font smoothing. Add `@import "@softure-ai/theme-notion/page.css";` after the kit's `base.css`
  in `globals.css` (both README wirings show it); an app that kept those rules itself drops them.
- `FilterChip` and `FilterChipAdd` (#737): a list's filter pills as a Notion database view draws them, a 24 px
  `rounded-full` pill `icon · Label: value ▾` that opens a `DropdownMenu` of options (pass `DropdownMenu` items as
  children) in the design system's popover. `isActive` turns the pill into the blue tag and sets `data-active`;
  `data-slot="filter-chip"`, `filter-chip-value` and `filter-chip-add` mark the parts. `FilterChipAdd` is the
  "+ Add filter" pill; its text comes from `notionMessages.en.filterChip.add` and is replaced through `label`. An app
  that styled its own filter trigger replaces it with `import { FilterChip, FilterChipAdd } from "@softure-ai/theme-notion"`.
- `Code` and `CodeBlock` (#740): inline code (`text-code` mono, `red` on `secondary`, `rounded-xs px-1`) and a mono
  block on `muted` (`rounded-lg px-4 py-3`) that scrolls sideways, or wraps with `wrap`. `label` makes the block a
  named, focusable region. `data-slot="code"` / `data-slot="code-block"`. An app that writes these classes on its own
  `<code>` and `<pre>` replaces them with `import { Code, CodeBlock } from "@softure-ai/theme-notion"`.
- `Steps` (#738): an ordered process (the stages of a multi-step task, the phases of a migration, the steps of one
  run) as an `<ol>`. Each step has a number in a badge coloured by its `state` (`done`, `current`, `todo` default,
  `failed`), a `title`, an optional `note` and an optional `aside`; layouts `row` (a wrapping grid of cards, the
  current one on `blue-bg`) and `list` (compact rows). The current step carries `aria-current="step"`, each state is
  also a screen-reader word (`stateLabels` replaces the English copy, `notionMessages.en.steps`), and
  `data-slot="steps"`, `data-step`, `data-state` mark the parts. An app that draws its own stage lists replaces them
  with `import { Steps } from "@softure-ai/theme-notion"` and maps its own stage status to the four states.
- `SortableList`, `SortableItem` and `SortableHandle` (#752): a list whose rows are reordered by dragging, on the
  headless `@dnd-kit/core` and `@dnd-kit/sortable` (new dependencies of the package). A long press of 500 ms lifts a
  row on a touch screen (`holdDelay`, `tolerance` 8 px: a swipe before the hold scrolls, a tap still activates the
  row), the keyboard reorders with Space or Enter, the arrows and Escape, and the row moves only up and down. The
  lifted row is styled by the theme (`data-dragging`: `accent-strong`, `shadow-menu`, raised); every row is
  `touch-manipulation select-none` without the long-press callout. `items` (ids in order) and
  `onReorder(next, { id, from, to })` keep the order with the app. `instructions` and `announcements` (strings with
  `{item}`, `{position}`, `{total}`; English defaults in `notionMessages.en.sortable`) take the app's wording, and
  `getItemLabel` names a row. `dragBy="handle"` drags only by a `SortableHandle` grip button. An app that wired
  dnd-kit itself replaces its `DndContext`, sensors, `SortableContext` and the composed lifted-row classes with
  `import { SortableList, SortableItem } from "@softure-ai/theme-notion"`, passes its message-dictionary strings as
  `instructions` and `announcements`, and drops its own `@dnd-kit/*` dependencies unless it uses them elsewhere.
- A test suite in eight layers (#741, README "Testing"): every export rendered, a class parity fixture, a guard
  against the pinned shadcn new-york v4 sources with the listed deltas, behaviour, Tailwind generation, visual
  regression and axe (WCAG 2.1 AA, colour contrast included) in CI, inventory. Nothing for an app to change.

## 0.2.0

- Needs `@softure-ai/theme-kit` `^0.1.2` (was `^0.1.0`): the version that ships `base.css` and `maplibre.css`, which
  both wirings in the README import.
- README (#718): both wirings import the kit's `base.css` (the page base on `body`) and, for an app with MapLibre maps,
  `maplibre.css`. Needs `@softure-ai/theme-kit` with those files (the next kit release). An app that kept its own
  `body` rule (`margin: 0`, `background: var(--background)`, `color: var(--foreground)`,
  `font-family: --theme(--font-sans)`) or `body .maplibregl-map { font-family: … }` replaces them with the two
  `@import` lines after `theme.css`.
- `TabBar` (#723): a screen's tabs as line tabs where each tab is a link (`<a href>`), so the shown tab lives in the
  address and a link, a form's return or a reload land on the same tab. Optional icon before the label and count
  after it (0 included); the current link carries `aria-current="page"`; the row scrolls sideways on a phone.
  `data-slot="tab-bar"`, `data-tab` and `data-slot="tab-bar-count"` mark the parts. An app that keeps its own copy
  replaces it with `import { TabBar } from "@softure-ai/theme-notion"`; the props are the same (`label`, `tabs`,
  `current`). For client-state tabs keep `Tabs`.
- Tones (#720): `TONES`, `Tone` (`default`, `success`, `warning`, `danger`, `muted`), `TONE_COLORS` (a tone's palette
  colour, `null` for `default`) and the literal class maps `TONE_TEXT` (`text-*`), `TONE_FILL` (`bg-*`) and
  `TONE_EDGE` (`border-l-*`), generated by the shipped `theme.css`. Migration for an app with its own tone files:
  delete its `Tone` type and class maps, import them from the package, keep only the app's meaning-to-tone table,
  and drop any `@source` the app added for those class names.
- `SidePanel` (#724): a non-modal panel at a side of a canvas (a map) that leaves the canvas usable, unlike the modal
  `Sheet`. Layouts `over`, `beside`, `left`, `list`; hidden while closed, focus moves in when it opens, Escape and the
  close button call `onClose`. An app that kept its own copy replaces it with the import (same props; `closeLabel` is
  now optional, default "Close") and drops its own file.
- `PageHeader` takes `crumbsLabel` (#719): the accessible name of the breadcrumb it renders for `crumbs`, so an app
  in another language replaces the built-in English "breadcrumb". Without it the markup is unchanged.
- `MarkPopover` (#725): a counted tag (`badgeVariants({ variant: "tag", color })` with an icon and a count) that opens
  the design system's popover listing entries, on the browser's Popover API with no client state, phrasing
  elements only (`data-slot="mark"`, `data-slot="mark-popover"`). An app with its own copy of this mark deletes it
  and imports `MarkPopover` (and `MarkPopoverProps`) from `@softure-ai/theme-notion`: same props, same markup and
  classes; its domain marks (warnings, tickets) keep passing their entries as `role="listitem"` spans.
- `StatsFold`, `StatCards` and `StatPills` (#722): a screen's summary figures, folded under a heading (native
  `<details>`, closed by default), as a wrapping row of cards (label, figure in its tone, optional hint and aside tag,
  `isFullWidth` / `isOneRow` layouts) and as "label **value**" tags. `data-slot`, `data-stat`, `data-tone` and
  `data-layout` mark the parts. An app that kept these as its own code drops them and imports them from the package.
- `DetailTable` (#721): an item's details as a label and value table; rows without a value are left out, and nothing
  renders when no row has one. On a phone the label sits above its value.
- `FoldRow` (#721): an item as one folding list row (chevron, title, facts, tone badges) that opens in place to a
  `DetailTable` plus optional children; a native `<details>`, closed by default, no client state. `data-slot` names:
  `fold-row`, `fold-row-summary`, `fold-row-heading`, `fold-row-fact`, `fold-row-badges`, `fold-row-content`,
  `detail-table`.

## 0.1.1

- No change to the package itself: the first version published through the npm trusted publisher (OIDC) with
  provenance, without a token.

## 0.1.0

- First version (#708): `NOTION_THEME` (the Notion design system's tokens), `theme.css` (tokens, Tailwind
  utilities, `dark:` on the theme's scheme rule, tw-animate-css, the components as Tailwind sources), 36 shadcn/ui
  components with the Notion deltas, `Status`, `PageHeader`, `PropertyList`, `PageFrame`, `PALETTE_COLORS`,
  `ICON_STROKE_WIDTH`, `cn`, the built-in English copy with props to replace it, and `sft-bridge.css` for the pages of
  the SOFTURE packages.
- On the kit's theme package contract (#708): `theme` (the standard export, same as `NOTION_THEME`, declared with
  `defineTheme`), `softureTheme` in `package.json`, and `theme.css` built by the kit's `softure-theme-css` instead of
  a script of its own.
