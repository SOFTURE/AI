# @softure-ai/theme-notion

The Notion design system as a package: shadcn/ui (style new-york v4, Radix primitives, Tailwind CSS v4,
`lucide-react` icons) with Notion's tokens and the system's component deltas. The look: lots of white, warm graphite
instead of black, grey highlights instead of borders, colour only where it carries meaning. Built on
[`@softure-ai/theme-kit`](../theme-kit/README.md).

## Install and wire up (Next.js App Router)

```bash
npm i @softure-ai/theme-notion tailwindcss @tailwindcss/postcss
```

```css
/* app/globals.css */
@import "tailwindcss";
@import "@softure-ai/theme-notion/theme.css";       /* tokens, utilities, dark:, animations, the components' classes */
@import "@softure-ai/theme-notion/sft-bridge.css";  /* optional: @softure-ai/ui components and package pages */
@import "@softure-ai/theme-notion/base.css";         /* body on the theme's background, text colour and font */
@import "@softure-ai/theme-notion/page.css";         /* body text 14 px, blue text selection, font smoothing */
@import "@softure-ai/theme-notion/maplibre.css";     /* only if the app shows MapLibre maps */
```

Every stylesheet comes from the theme. `base.css`, `maplibre.css` and `preflight.css` are the kit's
([`@softure-ai/theme-kit`](../theme-kit/README.md)), re-exported by the theme: they resolve the kit from the theme's own
dependency, so the app declares only the theme and gets the kit version the theme was built against, in any package
manager layout.

`theme.css` names the package's components as Tailwind sources, so their classes are generated without the app
listing `node_modules`. It clears Tailwind's default palette: only the theme's colours exist as utilities.

**`@softure-ai/ui` components on the theme.** `sft-bridge.css` points ui's `--sft-*` tokens (colours, fonts, radii,
shadows) at the Notion tokens on every scheme scope (`:root`, `.light`, `.dark`, `[data-theme]`) and in every
`PageFrame`, outside any `@layer`, so a ui component takes the theme wherever it sits: a chat panel in the app shell,
a card in a `.dark` band, or a package page (sign-in, OAuth consent) in a `PageFrame`. Spacing, text sizes and
durations stay ui's. An app that wants another value for one token writes its own `--sft-*` rule after the import.

An app that also renders pages of the SOFTURE packages (on `@softure-ai/ui`'s `--sft-*` tokens) keeps their base by
taking the scoped preflight instead of Tailwind's:

```css
@import "@softure-ai/ui/styles.css";                 /* first: it declares the layer order */
@layer theme, base, components, utilities;
@import "tailwindcss/theme.css" layer(theme);
@import "@softure-ai/theme-notion/preflight.css";   /* Tailwind's preflight, only inside [data-slot] elements */
@import "tailwindcss/utilities.css" layer(utilities);
@import "@softure-ai/theme-notion/theme.css";
@import "@softure-ai/theme-notion/sft-bridge.css";
@import "@softure-ai/theme-notion/base.css";         /* nothing else styles body under the scoped preflight */
@import "@softure-ai/theme-notion/page.css";
@import "@softure-ai/theme-notion/maplibre.css";     /* only if the app shows MapLibre maps */
```

`base.css` gives `body` the theme's background, text colour and sans font without the browser's 8 px margin, so a
page without a shell root, the dark scheme and the Radix portals mounted on `body` (select lists, menus, sheets) all
take the theme. It also gives every `border` without a colour class the theme's `border` grey and outlines a
half-transparent `ring` (shadcn/ui's `globals.css` rule), so table rows, accordion items, alerts and sheets do not
draw in the text colour. `maplibre.css` puts the theme's sans font on MapLibre maps (markers, popups, the attribution), which
`maplibre-gl.css` sets to Helvetica. `page.css` carries the rest of the design system's base layer: text outside the
components at the panel size (`text-sm`, 14 px, instead of the browser's 16 px), selected text on `blue-tag`, and
`-webkit-font-smoothing: antialiased` on `html`. All three read the theme with `--theme()` or its tokens, so they go through the app's Tailwind
after `theme.css`; the app's `globals.css` keeps only `@import` lines.

```tsx
import { Button, Badge, Status, PageHeader, TooltipProvider, Toaster } from "@softure-ai/theme-notion";
import { CircleCheck } from "lucide-react";

<TooltipProvider>
  <PageHeader title="Projects" crumbs={[{ label: "Workspace", href: "/" }, { label: "Projects" }]} />
  <Badge variant="tag" color="blue">Marketing</Badge>
  <Status color="green" icon={CircleCheck}>Done</Status>
  <Button>Save</Button>
</TooltipProvider>
<Toaster />
```

**Dark scheme.** Light by default, dark by the system setting; `class="dark"` (`next-themes` with
`attribute="class"`) or `data-theme="dark"` (`@softure-ai/ui`'s `ThemeScript` and `ThemeSwitch`) choose it, and
`light` the other way. `Toaster` follows the system unless it gets `theme="light" | "dark"`. `toast` (sonner's, exported
by the theme) shows a toast in it from client code.

**Copy.** The components' built-in texts are accessible names in English (`notionMessages.en`). Pass the app's own
wording by props: `Breadcrumb aria-label`, `BreadcrumbEllipsis label`, `PageHeader crumbsLabel`,
`DialogContent closeLabel`, `DialogFooter closeLabel` (the `showCloseButton` button's text), `SheetContent closeLabel`, `SidePanel closeLabel`, `AsidePanelToggle showLabel hideLabel`,
`AsidePanel widenLabel narrowLabel closeLabel`, `AsidePanelSidebarOpener label`, `Steps stateLabels`, `CopyButton label copiedLabel failedLabel`, `HelpTooltip label`, `StarRating label messages`, `TableSortHead label`,
`TableViewSettings label messages`, `DatePicker messages`, `DateTimePicker messages`,
`Sidebar mobileTitle mobileDescription`, `SidebarTrigger label`, `SidebarCollapseToggle collapseLabel expandLabel`, `SidebarRail label`, `Spinner aria-label`,
`CommandDialog title description` (`title` also names its search field), `Command label` (the search field's
name outside a `CommandDialog`; without it the field has none), `SortableList instructions announcements`, `SortableHandle label`,
`Board instructions announcements emptyText sectionHandleLabel sectionInstructions`.

### Imports from Server Components

Import from the package root everywhere: `import { Card, Toaster } from "@softure-ai/theme-notion"`. The entry names
every export (no `export *`), so a bundler follows only the names a file uses. This matters on the server side: a
Server Component's import of a `"use client"` module makes that module part of the page's first scripts, and a star
re-export of such a module cannot be narrowed, so every client component would be sent with every page (#2123). A
test of the package refuses a star re-export in the entry.

### What loads when first needed

Two parts stay out of a page's first scripts until something asks for them:

- **The sidebar's labels.** `SidebarMenuButton tooltip="…"` shows its label only beside a sidebar folded to icons
  on a desk. The tooltip and the library that places it load when a sidebar first folds (or starts folded), so the
  label is there before a pointer reaches a button; a page whose sidebar stays open never loads them.
  `SidebarProvider` no longer wraps the app in a `TooltipProvider`: a `Tooltip` with no `TooltipProvider` above it
  provides for itself, and one under the app's own provider uses it, its `delayDuration` included.
- **Toasts, for a layout that chooses so.** `<DeferredToaster />` in place of `<Toaster />` and `deferredToast` in
  place of `toast`: the toast stack (sonner) loads with the first `deferredToast` call, and a toast asked before it
  has loaded is shown once it has, in the order asked. `deferredToast(message, options?)` and its `.success`,
  `.error`, `.info` and `.warning` take sonner's message and options and return nothing; sonner's `toast` returns an
  id and has `promise`, `dismiss` and `custom`, so a layout that needs those keeps `Toaster` and `toast`. Use one
  pair in a layout, not both: `toast` does not start the deferred stack.

  ```tsx
  // layout (Server Component)
  import { DeferredToaster } from "@softure-ai/theme-notion";
  <DeferredToaster position="bottom-center" />

  // a client component
  import { deferredToast } from "@softure-ai/theme-notion";
  deferredToast.success("Saved", { description: "The page is up to date." });
  ```

## Rules, in short

- Background `background`, text `foreground`, secondary text `muted-foreground`. Never pure black.
- Hover is the grey `accent` background, never a border or a shadow; selected and pressed use `accent-strong`.
- One `primary` (blue, `#0171cf`) action per screen. Other buttons are `secondary`, `outline` or `ghost`; a button
  over a map or an image is `floating`.
- A palette colour (`gray`, `brown`, `orange`, `yellow`, `green`, `blue`, `purple`, `pink`, `red`, each with `-bg`,
  `-tag`, `-tag-foreground`) marks an area (a tag) or a state (a status, a callout), never decoration. The same
  colour always means the same thing; the app keeps its own table of meanings.
- Borders are quiet. Form fields have the grey `field` background and a thin `input` border; focus is the blue
  `ring`. Things that float use shadows, not borders: `shadow-menu`, `shadow-dialog`, `shadow-card`.
- Type: system sans, mono for identifiers. `text-page-title` 40/48 bold once per screen, `text-heading-1..3`
  30/24/20, `text-body` 16/24, `text-ui` 14/20 (panels), `text-small` 12/16, `text-section-label` 12/16 medium.
- Spacing on a 4 px grid (`p-1` = 4 px). Sizes: `sidebar-width` 240, `content-width` 708, `content-width-wide` 1152,
  `control-height` 28, `row-height` 34, `touch-target` 44 (rows and controls meant to be tapped on a phone, e.g.
  `min-h-touch-target md:min-h-row-height`). Radius: `rounded-xs` 3 (tag, checkbox), `sm` 4 (tooltip, kbd), `md` 6
  (button, field, menu item), `lg` 8 (callout, card), `xl` 10 (menu, select, dialog), `full` (switch).
- Icons: lucide at `ICON_STROKE_WIDTH` (1.75), 16 px in text; they inherit the text colour. No emoji in the interface.
- Statuses always carry a word and an icon, so states read apart without telling green from red.
- A badge never leaves its container (`max-w-full`). In a narrow one (a grid card, a table cell) a `Status` word that
  does not fit ends in an ellipsis while the icon keeps its size, and the full word is the badge's `title` when it is
  a string or a number (pass `title` for any other node). A plain `Badge` clips its text at the end; wrap the
  text in `<span className="min-w-0 truncate">` for an ellipsis, or pass `wrap` (`<Badge variant="tag" wrap>`) to let
  the badge grow in height and wrap its words on more lines (a long word breaks inside it), keeping its colour and
  padding; a wrapping badge renders `data-wrap="true"`.
- A badge's icon takes the badge's size (12 px in a `Badge`, 16 px in a `Status`) unless the icon sets its own: a size
  utility on the icon (`<TriangleAlert className="size-3.5" />`) wins, as it does in a `Button`. Leave it out to keep
  the badge's size.
- A badge names its colour and variant in attributes, so a browser test checks them without parsing classes: a
  `Badge` with a palette `color` renders `data-color="<color>"` next to `data-variant` (none for `color="none"`), and
  a `Status` renders `data-color` the same way (`[data-slot=badge][data-color=red]`).
- Installed on a phone's home screen (`viewport-fit=cover`), the parts at a screen edge pad by the screen's
  safe-area insets on the edges they touch: `SheetContent` (every `side`, its close button too), the `Sidebar` on a
  phone, the popper `SelectContent` (its height stops short of the inset it opens towards) and `PageFrame`. The insets
  are 0 on a desktop and in a browser with its own bars. Padding passed to `SheetContent` replaces the inset on that
  edge, so put content padding on its children (`SheetHeader`, `SheetFooter`, an inner `div`). An app pads its own
  screen roots with the same classes: `pt-[env(safe-area-inset-top)]`, `pb-[env(safe-area-inset-bottom)]`,
  `pl-[env(safe-area-inset-left)]`, `pr-[env(safe-area-inset-right)]`.
- `DialogContent` and `SheetContent` focus their first form field on open (`input`, `select`, `textarea` or a
  `combobox`, not disabled), not the first focusable element, so a help `TooltipTrigger` beside a label does not open
  its tooltip over the form. With no field Radix's default focus stays; an app's `onOpenAutoFocus` runs first and
  keeps control when it calls `event.preventDefault()`. Tab onto the trigger still shows the tooltip.
- Figures, bar segments and box edges take a **tone** by what they mean: `default` (text colour), `success` (green,
  done), `warning` (orange, to do), `danger` (red, owed or failing), `muted` (gray, out of play). `TONE_COLORS` gives
  a tone's palette colour (`null` for `default`); `TONE_TEXT`, `TONE_FILL` and `TONE_EDGE` give literal class names
  (`text-*`, `bg-*`, `border-l-*`) that the shipped `theme.css` already generates, so the app adds no `@source`. The
  app keeps only its meaning-to-tone table:

  ```tsx
  import { TONE_TEXT, type Tone } from "@softure-ai/theme-notion";

  const PAYMENT_TONE: Record<"paid" | "due" | "overdue", Tone> = { paid: "success", due: "warning", overdue: "danger" };
  <span className={TONE_TEXT[PAYMENT_TONE.overdue]}>1 200</span>
  ```

## Components

All 37 shadcn/ui components of the design system, exported from the package root: accordion, alert, alert-dialog,
avatar, badge, breadcrumb, button, button-group, card, checkbox, collapsible, command, dialog, dropdown-menu, empty,
field, input, input-group, item, kbd, label, popover, progress, radio-group, scroll-area, select, separator, sheet,
sidebar, skeleton, sonner (`Toaster`), spinner, switch, table, tabs, textarea, tooltip. Compositions: `Status` (badge, icon,
word), `ResultBadge` (a result as a filled tag in its tone's colour, with an icon and a word, below), `PageHeader` (breadcrumb, icon box, title, description, actions under it or on the title row, and the page's `status` on the actions row), `PageLayout` (a screen in the app shell: its
`PageHeader`, then its sections, at one width and spacing, below), `PropertyList` (fields of one record),
`DetailTable` (an item's details as a label and value table, laid out fixed at its container's width, each label
above its value where the table is narrower than 28rem), `FoldRow` (a list row folding open to a `DetailTable`
and more, a native `<details>`), `PageFrame` (a page outside the app shell, such as a package's sign-in page),
`SidePanel` (a non-modal panel at a side of a canvas, below), `ResizeHandle` (a drag handle that sets a column's width, below), `AsidePanelProvider`, `AsidePanelToggle`,
`AsidePanel` and `AsidePanelSidebarOpener` (a panel slid in from the right of the app shell, beside the content, below), `SheetMenu`, `SheetMenuItem` and `SheetMenuButton`
(navigation rows in a side `Sheet`, a phone's drawer, below), `TabBar` (a screen's tabs as links with an optional icon,
count and status mark, the shown tab in the address, nested strips with `level="sub"`, below; `Tabs` keeps it in client
state), `MarkPopover` (a counted tag that opens a
list of what it counts, below), `FilterChip` and `FilterChipAdd` (a list's filter pills, below), `Steps` (numbered
stages with a state, below), `Timeline` (dated entries on a vertical rail, below), `Code` (inline code) and `CodeBlock` (a mono block for logs and paths, below),
`CopyButton` (one value to the clipboard, with a moment of "Copied", below),
`HelpTooltip` (a field's "?" hint that opens on hover, focus, click and tap, below),
`StarRating` (1 to 5 stars, shown read only or picked by tap, click or the arrow keys, below),
`TableSortHead` with `sortRows` and `nextSortDirection` (a table column header that sorts its column, with
`aria-sort` and a direction chevron, below),
`TableViewSettings` (a table's columns shown, hidden and reordered from a Notion-style "Properties" menu, with
`applyColumnVisibility` and `useTableColumns`, below),
`DatePicker` and `DateTimePicker` (a day, or a local date and time, picked from the theme's calendar, below),
`Prose` (the text styles of a long read the app does not draw itself, such as Markdown rendered to HTML, below),
`SortableList`, `SortableItem`, `SortableHandle` and `SortableActivator` (rows reordered by dragging, below),
`Board` (a Kanban board whose cards move inside a column and between columns, in foldable sections too, whose
sections can be cards and move as a whole, with `applyBoardMove`, `applyBoardColumnsMove` and `applyBoardSectionMove`,
below),
`List`, `ListItem` and `ListRow` (a list of rows, compact or roomy by the page's density, below),
`ListEntry` (a list row with an identity and a right column, its state over its controls, below),
`ExternalTextLink` and `GitHubIcon` (a text link that leaves the app, and the GitHub mark for forge links, below),
`RowActionsMenu` (a row's other actions behind a "More actions" button, the destructive one last and confirmed, below),
`ListGroup` and `ListGroupHeading` (a run of rows under a heading that sticks at the top of its scroll, below),
`MiniProgress` (a compact bar with its figure inside, for a table cell or a tile, below),
`UpdatePrompt` (the offer to reload into a new build, for an installed app, below),
`InstallBar` (the offer to install the app on a phone, below),
`PullToRefresh` (the pull down to refresh of an installed app, below),
`LaunchScreen` (an installed app's icon, name and progress while its first page loads, below),
`TopLoadingBar` (a thin bar at the top while a route loads on a wide screen, below),
`RouteLoading` (the launch screen or the top bar, picked by the browser, below),
`UploadField`, `UploadList`, `UploadItem` and `UploadSummary` (pick or drop files, one row per file with progress,
retry and remove, and the upload as a whole over the list, below),
`VoiceRecorder` (record a voice reading a text: microphone picker, level meter, countdown, listen, retake, send;
below),
`VideoPlayer` (a video with the theme's own controls: play, pause, steps, a timeline to drag, marks at seconds and
the app's actions; below),
`FileInput` (a compact file picker for a form row: a button and the chosen file's name, below),
`DocumentViewer`, `DocumentList` and `DocumentRow` (a PDF's pages or an image shown inside the page, with page count
and zoom; one row per document with its type, size and an "available offline" mark, below),
`FormGrid` (fields side by side whose label, control and hint line up across columns, below).

**Touch sizes.** The controls a phone view taps most reach the `touch-target` token (44 px, Apple's HIG and WCAG
2.5.5): `Button` sizes `touch` (44 px high, padded like `lg`) and `icon-touch` (44 × 44), `SelectTrigger`
`size="touch"`, and `SelectItem` at least 44 px high, for a whole list (`SelectContent size="touch"`) or one item
(`SelectItem size="touch"`; an item's own `size` wins over its list's). The same rule holds for the dropdown menu
(`DropdownMenuContent size="touch"`, or `size="touch"` on a `DropdownMenuItem`, `DropdownMenuCheckboxItem`,
`DropdownMenuRadioItem` or `DropdownMenuSubTrigger`) and the tabs (`TabsList size="touch"` grows to its triggers,
each at least 44 × 44, or `TabsTrigger size="touch"`). `TabBar size="touch"` draws every tab link at least 44 × 44 (`data-size="touch"`); its `linkComponent` (a router's link such as `next/link`, which takes `href`, `className`, `children`, `title`, `data-tab`, `data-size` and `aria-current`) draws every tab, so a tab click is a client navigation instead of a full document load; and its
`tabClassName` goes on every link after the size (`tabClassName="md:h-control-height md:min-w-0"` on a desktop). When its tabs overflow the strip (a phone), `TabBar` scrolls the strip itself, never the page, so the current tab is
whole on load and whenever `current` changes, and fades each edge that hides tabs (`data-overflow-start`,
`data-overflow-end` on the nav, a static 32 px mask, so nothing moves under reduced motion). `Switch size="touch"` is a 44 × 44 square that draws the same 26 × 16 track
inside it and keeps the track's place in the layout (negative margins), so a phone taps the whole square; `className="md:m-0
md:h-4 md:w-[26px]"` brings the plain switch back on a desktop. `AccordionTrigger size="touch"` is at least 44 px high
whatever its padding, and `DialogContent closeButtonSize="touch"` draws the close button 44 × 44 around the same
icon. Each sets its height with a plain class, so one breakpoint class brings the pointer size back on a desktop.
For the common case, a touch target on a phone and the theme's 28 px control from `md` up, `Button` has the sizes
`touch-compact` (the `touch` size below `md`, the `default` size from `md`) and `icon-touch-compact` (44 × 44 below
`md`, 28 × 28 from `md`), and `SelectTrigger` has `size="touch-compact"` (44 px below `md`, 28 px from `md`).
`AlertDialogAction` and `AlertDialogCancel` take the button's sizes, so `size="touch-compact"` works there too.

```tsx
<Button size="touch-compact">Save</Button>
<Button size="icon-touch-compact" aria-label="Add"><Plus /></Button>
<AlertDialogCancel size="touch-compact">Cancel</AlertDialogCancel>
<Button size="touch" className="md:h-8">Save</Button>
<Select>
  <SelectTrigger size="touch-compact" aria-label="View"><SelectValue /></SelectTrigger>
  <SelectContent size="touch" position="popper">
    <SelectItem value="table" className="md:min-h-7">Table</SelectItem>
  </SelectContent>
</Select>
<DropdownMenuContent size="touch">
  <DropdownMenuItem className="md:min-h-7">Rename</DropdownMenuItem>
</DropdownMenuContent>
<TabsList size="touch">
  <TabsTrigger value="all" className="md:min-h-0 md:min-w-0">All</TabsTrigger>
</TabsList>
```

**`TabBar` status, no current tab and nested strips.** A tab's `status` (`{ tone, label }`) draws a 14 px mark after
its label and count in the tone's colour: `success` a check, `warning` an alert triangle, `danger` an x, `neutral` a
hollow dot (the shapes of `ResultBadge`). The mark is hidden from assistive technology (`data-slot="tab-bar-status"`,
`data-tone`); its `label` follows as visually hidden text (`data-slot="tab-bar-status-label"`), so a screen reader reads
the tab as "Site, all current". `current={null}` shows a strip with no tab chosen yet: no tab carries `aria-current`,
nothing scrolls, and the overflow fades still follow the strip. `level="sub"` draws a strip nested under another as
subordinate (`data-level="sub"` on the nav): no full-width border of its own, 24 px tabs in regular 14 px text, and the
current tab as a filled pill instead of a second underline; `size="touch"` still makes every tab 44 × 44.
A tab's `title` goes on its link as the native tooltip (and to `linkComponent`): a short label such as `APP` keeps
its full name `owner/APP` on hover; a tab without it renders no `title`.

```tsx
<TabBar
  label="Groups"
  current={group}
  tabs={groups.map((g) => ({ key: g.id, label: g.name, href: `?group=${g.id}`, status: { tone: g.tone, label: g.state } }))}
/>
{group === null ? null : (
  <TabBar
    label={groupName}
    level="sub"
    current={project}
    tabs={members.map((m) => ({ key: m.id, label: m.name, title: m.fullName, href: `?group=${group}&project=${m.id}`, status: { tone: m.tone, label: m.state } }))}
  />
)}
```

**`PageLayout`.** A screen inside the app shell: its `PageHeader` (the `header` prop takes the same props), then its
sections, usually titled `Card`s, in one grid with the theme's 16 px spacing (`gap-4`). Every page that uses it gets
the same width and the same gap under the header, so an app needs no wrapper of its own. `width="full"` (the default)
takes the content area's width; `width="content"` caps a reading page at 48 rem (`max-w-3xl`) and centres it. The grid
is `min-w-0`, so a wide table scrolls inside its card instead of widening the page. `data-slot="page-layout"` and
`data-width` mark the root.

**`PageHeader` `status`.** How fresh the page's data is ("Read 14:02", "Updated 2 Dec"), on the actions row: after the
actions, in small muted text, pushed to the end with `ms-auto`, so it stays on the right of whatever line it wraps to on
a phone. With no actions it is alone on that row, on the right. `data-slot="page-header-status"` marks it; without
`status` the header renders as before.

```tsx
<PageHeader title={project.name} actions={<Button size="sm" variant="outline">History</Button>} status={`Read ${readAt}`} />
```

**`PageHeader` `actionsPlacement`.** `"title-row"` puts the actions, with the `status`, on the title's row from md up:
right-aligned, centred on the title, and a long title wraps to their left instead of running under them. Below md they
stay under the description, as with `"below"` (the default). Use it for a header whose only action is a quiet secondary
link, such as a history link on a list screen. The actions wrapper is `data-slot="page-header-actions"`.

```tsx
<PageHeader title="Invoices" actionsPlacement="title-row" actions={<Button size="sm" variant="ghost">History</Button>} />
```

`"title-row-always"` keeps the actions on the title's row at every width, a phone included: for one short action beside
a short title (a history link on a phone's list screen), where moving it under the description would push the content
down. The header marks it with `data-actions-placement="title-row-always"`.

```tsx
<PageLayout header={{ title: "Projects", crumbs: [{ label: "Workspace", href: "/" }, { label: "Projects" }] }}>
  <Card>
    <CardHeader>
      <CardTitle>Active</CardTitle>
    </CardHeader>
    <CardContent>…</CardContent>
  </Card>
</PageLayout>
```

**`FoldRow`.** An item as one list row in a native `<details>`: a chevron, the title, short facts and badges on the
right; opened, it shows a `DetailTable` and its `children`. The bar and the opened content share one 8 px
horizontal inset (`px-2`; the content is padded 12 px top and bottom, `py-3`), so the table starts under the chevron;
`isInset` indents it under the title instead (32 px on the left) and sets `data-inset` on the content, like
`StatsFold`. A row with a summary of its own (icons, a status) passes `summary`,
drawn after the chevron in place of `title`, `facts` and `badges`; `details` and `detailsLabel` are optional together,
so the content can be several tables or a list. `size="touch"` makes the summary at least the `touch-target` height
(44 px) instead of the row height, for a phone list. `actions` puts controls in a right column of the row's bar (a
delete button, a menu), beside the `<details>` rather than inside its `<summary>`, so clicking one never folds the row;
`status` puts the item's status above them in the same column. The column spans the summary's full height however
many lines it wraps to, and the summary and the column light as one box when the row is open or hovered. Below `md`
the column falls under the summary and each action is at least 44 px. With a column the row is a grid
(`data-slot="fold-row-with-actions"`, which carries the bottom border) and the opened content sits under the whole bar
as the details' sibling, shown while it is open. By default the chevron and the column are centred on the bar;
`align="start"` lines both up with the summary's first line instead, for a summary of several lines (a title, a stage,
an outcome): the chevron sits in a box one line of `ui` text high (`data-slot="fold-row-chevron"`), and the column is
top-aligned, the status on the first line and the actions under it. `sideLayout="inline"` puts the status left of
the actions on one line from `md` up instead (state left of the controls, right-aligned, wrapping when it runs out of
room; centred on the bar, or at its top with `align="start"`); below `md` the column is one line under the summary
either way. `isOpenInitially` renders the row open (`<details open>`), for the row the
address points at; only the first render reads it, and the reader can still fold the row. `onOpenChange` is called
with the row's new state each time the reader opens or folds it (the native `toggle` event), so a client component can
render the opened content only once the row is open and leave a long list's hidden content out of the page; without
it the row keeps no client code and the markup is unchanged.

```tsx
<FoldRow title="Dentist" facts={["12.01.2027"]} badges={[]} detailsLabel="Visit details" details={rows} />
<FoldRow summary={<><Receipt aria-hidden="true" className="size-4" /> Invoice 12/2026 <Badge>Paid</Badge></>}>
  <InvoiceLines />
</FoldRow>
<FoldRow title="clip.mp4" badges={[]} status={<Status color="green">Paid</Status>} actions={<DeleteButton />} />
<FoldRow align="start" size="touch" summary={<ItemLines />} status={<Status color="blue">In progress</Status>} actions={<OpenButton />} />
<FoldRow sideLayout="inline" title="softure/ai" badges={[]} status={<ResultBadge tone="success">Readable</ResultBadge>} actions={<DeleteButton />} />
```

**`DetailTable`.** An item's details as label and value rows (`DetailRow { key, label, value, tone? }`); a row whose
value is `null`, `undefined` or empty is left out. `tone` (a `Tone`) draws a value that is a state in its colour
(`TONE_TEXT[tone]`, `data-tone` on its cell), links inside it included, so a `FoldRow`'s opened table reads like its
result badges; a value without a tone (a count, a time) keeps the default text colour.

```tsx
<DetailTable
  label="Check results"
  rows={[
    { key: "build", label: "Build", value: "Done", tone: "success" },
    { key: "deploy", label: "Deploy", value: <a href="/runs/42">Failed</a>, tone: "danger" },
    { key: "took", label: "Took", value: "3 min" },
  ]}
/>
```

**`FilterChip`.** The filters above a list or a table, drawn the way a Notion database view draws them: a 24 px pill
`icon · Label: value ▾` that opens a menu of options in the design system's popover. While the default value is
chosen the pill is muted; `isActive` (a non-default value) turns it into the blue tag and sets `data-active`. The
children are `DropdownMenu` items, so the menu works from the keyboard. `FilterChipAdd` is the "+ Add filter" pill
next to them (`label` replaces the built-in "Add filter"), opening a menu of the fields to filter by. On a page that
phones use, `size="touch"` on both pills makes them at least the touch target (44 px) high below `md` and keeps the
24 px pill from `md` up (`data-size="touch"`).

```tsx
<div className="flex flex-wrap gap-1">
  <FilterChip label="Status:" value={status ?? "all"} icon={<CircleDot aria-hidden="true" />} isActive={status !== null}>
    <DropdownMenuRadioGroup value={status ?? "all"} onValueChange={setStatus}>
      <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="failed">Failed</DropdownMenuRadioItem>
    </DropdownMenuRadioGroup>
  </FilterChip>
  <FilterChipAdd>
    <DropdownMenuItem onSelect={() => addFilter("owner")}>Owner</DropdownMenuItem>
  </FilterChipAdd>
</div>
```

**`SidePanel`.** A panel next to a canvas (a map) that leaves the canvas usable, so a switch inside shows its effect
at once (`Sheet` is modal). It sits on `background`, 24 rem wide, full width on a phone, with a heading and a ghost
close button. `over` and `left` float over the canvas with `shadow-menu`; `beside` and `list` are docked columns with
only their border, no shadow, so they look like the page's other columns next to them. Layouts: `over` (over the canvas's right side), `left` (over its left side),
`beside` (after the canvas, which shrinks to at least 24 rem or half) and `list` (a 24 rem column before the canvas);
`beside` and `list` cover the whole canvas on a phone. While closed it is `hidden`. Focus moves into it when it opens;
Escape inside or the close button calls `onClose`, and the caller moves focus back to its opener. An optional
`footer` is a strip with a top border pinned below the scrolling content (`data-slot="side-panel-footer"`), for an
action that belongs to the panel's foot; without it the panel has no strip.

```tsx
<div className="relative flex h-full">
  <button type="button" aria-controls="layers" aria-expanded={isOpen} onClick={() => setOpen(true)}>Layers</button>
  <Map className="flex-1" />
  <SidePanel id="layers" heading="Layers" layout="over" isOpen={isOpen} onClose={() => setOpen(false)}>
    {/* switches */}
  </SidePanel>
</div>
```

`SidePanel width` (pixels, optional) sets its width on a wide screen; phone-wide `beside` and `list` keep covering the
canvas. The width lives in the CSS variable `SIDE_PANEL_WIDTH_VARIABLE` (`--side-panel-width`) on the panel itself;
`page.css` registers it with `@property … inherits: false`, so a change restyles the panel alone, not every row inside
it (a panel of a few hundred rows went from ~1.3 s to ~30 ms of style work per drag, #1326).

**`ResizeHandle`.** A vertical handle on the right edge of a column (a list, a `SidePanel layout="list"`) that sets the
column's width: a pointer drags it, the arrow keys step it by `RESIZE_HANDLE_STEP` (16 px, Shift four times that), Home
and End go to `min` and `max`, a double click restores `defaultValue`. It is a focusable `separator` naming its column
with `aria-controls` and the width with `aria-valuenow`; it takes no width of its own (it lies over the border between
the columns) and shows `ring` while hovered, focused or dragged; hidden phone-wide. `onChange` gets every width,
`onCommit` the width once a drag, key or reset ends (the moment to keep it, e.g. in a cookie). `clampSize(value, min,
max, fallback)` (a plain module, callable in a Server Component) reads a kept width back within the limits.

```tsx
<div className="relative flex h-full">
  <SidePanel id="days" heading="Days" layout="list" isOpen onClose={close} width={width}>…</SidePanel>
  <ResizeHandle label={copy.resizeDays} controls="days" value={width} min={240} max={480} defaultValue={384}
    onChange={setWidth} onCommit={keepWidth} />
  <Map className="flex-1" />
</div>
```

A drag calls `onChange` on every pointer move, so a width kept in React state re-renders its whole screen per move.
`liveVariable` avoids that: during a drag the handle writes the width straight to that CSS variable on the `controls`
element and to its own `aria-valuenow`, then calls `onChange` and `onCommit` once, on release, with the final width
(nothing for a drag that ends where it started). Keys and a double click still call both at once. On release the
handle puts the variable back to its rendered value before `onChange`, so the next render owns the width again; a
missing `controls` element falls back to `onChange` per move. For a `SidePanel`:

```tsx
<ResizeHandle label={copy.resizeDays} controls="days" value={width} min={240} max={480} defaultValue={384}
  liveVariable={SIDE_PANEL_WIDTH_VARIABLE} onChange={setWidth} onCommit={keepWidth} />
```

**Sidebar on a phone closes on a page link.** Below `md` the `Sidebar` is a sheet; a plain press on a link to a page
of this site inside it (the main button, no modifier key, no `download`, opening in this tab) closes the sheet after
the link's own handler has started the navigation, so a `SidebarMenuButton asChild` with a router's `Link` needs no
`setOpenMobile(false)` of its own. A link to another site, a new tab or a button leaves it open;
`closeOnNavigate={false}` keeps it open for every link. A link to the page already shown closes it too and leaves no
extra back step: the sheet goes back over its own history entry, while a link to another page keeps the entry under
the router's push (#2035).

**Sidebar fold and kept state.** `SidebarCollapseToggle` folds the desktop menu (`Sidebar collapsible="icon"`) to a
rail of icons and back; put it in `SidebarHeader`. It is named for what it does next (`collapseLabel` "Collapse menu",
`expandLabel` "Expand menu"), carries `aria-expanded` and `aria-keyshortcuts="Control+B Meta+B"`, shows
`PanelLeftClose` or `PanelLeftOpen`, and is hidden below `md` (`max-md:hidden`), where the menu is a sheet with its own
close. An uncontrolled `SidebarProvider` keeps the choice in the `SIDEBAR_STATE_COOKIE` cookie (`sidebar_state`) for
`SIDEBAR_STATE_MAX_AGE`, 400 days, the browser's maximum. `readSidebarDefaultOpen(value)` (only `"false"` folds) turns
the cookie into `defaultOpen` on the server, so the first render shows the menu as the user left it; both come from a
plain module a Server Component can call.

```tsx
const cookieStore = await cookies();

<SidebarProvider defaultOpen={readSidebarDefaultOpen(cookieStore.get(SIDEBAR_STATE_COOKIE)?.value)}>
  <Sidebar collapsible="icon">
    <SidebarHeader>
      <SidebarCollapseToggle />
    </SidebarHeader>
    ...
  </Sidebar>
</SidebarProvider>
```

**`AsidePanel`.** A column of the app shell that slides in from the right, beside `SidebarInset`: the content
narrows next to it and stays usable (`SidePanel` is a panel over a canvas instead). `AsidePanelProvider` replaces
`SidebarProvider` (every other prop passes through) and keeps one side panel open at a time: while the panel is open
on a wide screen the left `Sidebar` (offcanvas) is folded, and opening the sidebar any way (its trigger, Ctrl+B,
`AsidePanelSidebarOpener`) closes the panel; closing the panel brings the sidebar back unless the user folded it.
`keepsSidebarOpen` lets both stay open instead: the sidebar keeps its own state, opening the panel never folds it and
opening the sidebar never closes the panel (the content narrows between the two).

- `AsidePanelToggle`: one icon button fixed at the top-right edge, in the same place open or closed, with
  `aria-expanded`, `aria-controls` and a label that switches between show and hide; `outline` while closed,
  `secondary` while open. Opening from it moves focus to the panel's heading (`tabIndex=-1`). `icon` (a
  `LucideIcon`) replaces the panel icons in both states, for a panel that holds one tool its users know by its icon.
  The toggle, the width switch and the sidebar opener show their label as a hover hint (`title`) too.
- `AsidePanel title`: an `aside` (`sticky top-0 h-dvh`, `border-l`) with a header holding the heading and a ghost
  width switch: `standard` (two fifths) or `half` (the shell split half and half). Escape closes it and returns focus
  to the toggle unless a dialog, menu, listbox or popover is open (`isOverlayOpen(document)`: Radix
  `data-state="open"`, `:popover-open` or `dialog[open]`; a closed popover left in the page does not count).
  Below `MOBILE_BREAKPOINT` it is a right `Sheet`, opened for that page only: the kept state never opens it there;
  `description` adds one line under the sheet's title (its `aria-describedby`). The `aside` carries `max-md:hidden`,
  so a phone served the wide-screen HTML (the server cannot tell the width) never paints it before hydration.
  Its children render only while it is open, so pass a lazily loaded body (`next/dynamic` with `ssr: false`) and
  screens that never open it never load its code.
- `AsidePanelSidebarOpener`: an icon button fixed at the top-left edge, shown only while the sidebar is folded on a
  wide screen; it brings the sidebar back and closes the panel (under `keepsSidebarOpen` it only brings the sidebar
  back, so give it a `label` that does not mention the panel).
- Kept state: `initialState` (`{ isOpen, width }`) and `save(state)`, called after each change on a wide screen; keep
  it per signed-in user (the app's database), so the panel opens the same way across screens, reloads and devices. A
  failed save keeps the choice on the page and reaches `onSaveError`. `isHidden` marks a screen that offers no panel:
  no toggle, no panel, and the sidebar stays open whatever the kept state says. `useAsidePanel()` reads the state.

```tsx
const MapPanel = dynamic(() => import("./map-panel"), { ssr: false });

<AsidePanelProvider initialState={panelState} save={savePanelState} isHidden={!offersMap}>
  <AppSidebar />
  <SidebarInset>
    <AsidePanelSidebarOpener />
    <AsidePanelToggle icon={MapIcon} />
    {children}
  </SidebarInset>
  <AsidePanel title="Map">
    <MapPanel />
  </AsidePanel>
</AsidePanelProvider>
```

**`SheetMenu`.** A phone's navigation drawer: a `Sheet` from the right with a heading and a ghost close button,
navigation rows at the top and one row at the foot, the way a desktop `Sidebar` ends with its foot menu.
`SheetMenu` (`ul`), `SheetMenuItem` (`li`) and `SheetMenuButton` (the row) mirror `SidebarMenu`, `SidebarMenuItem`
and `SidebarMenuButton`, but need no `SidebarProvider`. A row is full width, its icon and label left-aligned in the
`foreground` colour (`text-ui`, icons 16 px), 44 px tall on a phone (`min-h-touch-target`) and a 34 px list row from
`md` (`min-h-row-height`); hover, press and the active row (`isActive`, `data-active`) take `accent`, focus the
`ring`; `disabled` (or `aria-disabled` on a link) dims it to 50 % and drops its clicks. `asChild` renders a link with
the row's look (add `aria-current="page"` on the active one); wrap a row in `SheetClose asChild` to close the drawer
on a click. The heading and the foot are a recipe from the existing parts: `showCloseButton={false}` on
`SheetContent`, the close as a ghost icon `Button` in a `SheetHeader` row, and the foot rows in a `SheetFooter`
(already pushed to the panel's foot by `mt-auto`) with `border-t`.

```tsx
<Sheet open={isOpen} onOpenChange={setOpen}>
  <SheetContent side="right" showCloseButton={false} className="gap-0">
    <SheetHeader className="flex-row items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
      <SheetTitle>Workspace</SheetTitle>
      <SheetClose asChild>
        <Button variant="ghost" size="icon" aria-label={t("menu.close")}>
          <X aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} />
        </Button>
      </SheetClose>
    </SheetHeader>
    <nav aria-label={t("menu.label")} className="p-2">
      <SheetMenu>
        <SheetMenuItem>
          <SheetClose asChild>
            <SheetMenuButton asChild isActive>
              <Link href="/" aria-current="page">
                <House aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} />
                <span>{t("menu.home")}</span>
              </Link>
            </SheetMenuButton>
          </SheetClose>
        </SheetMenuItem>
      </SheetMenu>
    </nav>
    <SheetFooter className="border-t p-2">
      <SheetMenu>
        <SheetMenuItem>
          <SheetMenuButton onClick={signOut}>
            <LogOut aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} />
            <span>{t("menu.signOut")}</span>
          </SheetMenuButton>
        </SheetMenuItem>
      </SheetMenu>
    </SheetFooter>
  </SheetContent>
</Sheet>
```

An app that laid out ghost `Button`s itself (`size="lg" className="min-h-touch-target w-full justify-start text-ui
text-foreground"`) moves each row to `SheetMenuButton` and drops those classes.

A screen's summary figures: `StatsFold` (figures folded under a heading, closed by default, on native `<details>`),
`StatCards` (a wrapping row of figure cards: label, figure in its tone, optional `progress` bar under the figure,
optional `hint`, optional `aside` tag; `isFullWidth` and `isOneRow` change the grid) and `StatPills` ("label **value**" tags in one row). Each figure takes a
`tone`; the app keeps only its own table of which meaning takes which tone. A card's `progress` (0–100, clamped) draws
the package's 6 px `Progress` under the figure, filled in the card's tone (primary without one) and named by
`progressLabel` (default: the card's `label`). A card's `icon` (a Lucide icon component) is drawn before the label: 16 px,
`ICON_STROKE_WIDTH`, the label's muted colour, 6 px apart, `aria-hidden` (the label stays the card's text).
`StatsFold`'s content spans the heading row's full width (the same left and right edges as the row); `isInset` indents
it to line up with the title after the chevron.

```tsx
<StatsFold title="Summary">
  <StatCards
    label="Totals"
    cards={[
      { key: "paid", label: "Paid", value: "1,200", tone: "success", icon: Wallet },
      { key: "owed", label: "Owed", value: "300", tone: "danger", hint: "2 invoices", aside: { text: "+5%" } },
      { key: "hours", label: "Hours", value: "21.5 / 23.4 h", progress: 92, progressLabel: "Hours used" },
    ]}
  />
  <StatPills label="Counts" pills={[{ key: "late", label: "Late", value: "1", tone: "danger" }]} />
</StatsFold>
```

An ordered process: `Steps` (the stages of a multi-step task, the phases of a migration, the steps of one run). An
`<ol>` where each step has a number in a badge coloured by its `state` (`done` green, `current` primary, `failed` red,
`todo` muted, the default), a `title`, an optional `note` and an optional `aside` at its end (a tag naming the service
the step uses). Layouts: `row` (default, a wrapping grid of cards, the current one on `blue-bg`) and `list` (compact
rows with a square badge). The current step carries `aria-current="step"`; each state is also a word for a screen
reader (`stateLabels` replaces the English words). `data-slot="steps"`, `data-step` and `data-state` mark the parts.

```tsx
<Steps
  label="Invoice stages"
  steps={[
    { key: "period", title: "Period", state: "done" },
    { key: "document", title: "Document", state: "current", note: "2 files attached" },
    { key: "invoice", title: "Final invoice", aside: <Badge variant="tag" color="blue">KSeF</Badge> },
  ]}
/>
```

A dated sequence: `Timeline` (a trip's stays and the moves between them, an order's history, a project's milestones).
An `<ol>` named by `label` where each entry sits on one continuous vertical rail, running from the first marker to the
last: a marker in a palette `color` (`gray` by default) with an optional Lucide `icon`, then the body: an optional `time`
(muted, tabular figures), the `title`, an optional muted `description`, an optional `badges` row (statuses, tags) and
optional `children` under it (deadlines, notes). `size` `default` is a major entry (a 24 px round marker in the colour's
tag fill, the time above the title); `compact` is a minor entry between two major ones (the icon or a dot in the
colour on the page, the time after the title, the description and badges on one wrapping line). `line: "dashed"` dashes the rail through an entry for something
missing. With `onSelect` the body is a button; `actionLabel` is read before its visible text ("Show on the map"), so
the button's name says what it does and still contains every word it shows; `aside` sits at the right edge outside that
button, so a mark with its own popover never nests in it. With `fold` the entry folds open and closed instead: the body is
a disclosure button (`aria-expanded`, `aria-controls`, a chevron that turns when open) at least the `touch-target`
height, and `children` show only while it is open; `fold: {}` keeps its own state (closed, or open with
`isOpenInitially`), `fold: { isOpen, onOpenChange }` lets the app keep it. `fold` and `onSelect` exclude each other.
The colour never carries a meaning alone: put the state in
words in `badges`. `data` sets an app's own `data-*` attributes on the item. `data-slot="timeline"`,
`timeline-item` (with `data-item`, `data-size`, `data-line`), `timeline-rail`, `timeline-marker`, `timeline-item-body`
and the body's parts mark the parts.

```tsx
<Timeline
  label="Trip"
  items={[
    { key: "flight", size: "compact", icon: Plane, color: "green", title: "Flight", time: "7 Dec, 07:15", description: "Home → Hanoi" },
    {
      key: "hanoi", icon: BedDouble, color: "green", time: "8–9 Dec · 2 nights", title: "Hanoi",
      badges: <Status color="green" icon={CircleCheck}>Booked</Status>,
      onSelect: () => showOnMap("hanoi"), actionLabel: "Show on the map",
    },
    { key: "sapa", icon: CircleDashed, color: "yellow", line: "dashed", time: "11–12 Dec", title: "Sa Pa",
      badges: <Status color="yellow" icon={CircleDashed}>No stay</Status> },
    { key: "train", icon: TrainFront, color: "blue", time: "10 Dec, 22:00", title: "Train to Sa Pa",
      fold: {}, children: <p>Car 4, berth 12.</p> },
  ]}
/>
```

**`List`, `ListItem`, `ListRow`: list density.** A list of rows (days, places, a bag of items) that is `compact`
(tight rows, no line between them, the default) or `roomy` (a quiet `border` line between rows and one more 4 px step
around each, so the rows breathe). The density comes from `data-density` on the nearest ancestor (`<html>` for a user
setting, a page, a section) or `density` on the list itself; the lengths are theme-kit's `--list-row-y`,
`--list-item-y` and `--list-divider-width` (theme-kit README, "List density"). The line is drawn between rows only, so
a list of one has none; `ListItem` keeps the row away from the lines, so a row's rounded hover never touches them. On a
grey card (`secondary`, `muted`) pass `surface="tinted"`: the line takes the page's `background`, because in the dark
scheme the theme's `border` is that card's own grey.

```tsx
<html data-density="roomy">
  …
  <List as="ol" aria-label="Days">
    {days.map((day) => (
      <ListItem key={day.id}>
        <ListRow asChild>
          <button type="button" onClick={() => open(day.id)}>{day.label}</button>
        </ListRow>
      </ListItem>
    ))}
  </List>
  <List surface="tinted" density="compact">…</List>   {/* this one stays compact on a roomy page */}
```

`ListItem asChild` and `ListRow asChild` keep the app's own element (a sortable item, a link). For a list the app
renders with other components, `LIST_CLASSES` holds the same classes (`list`, `tintedList`, `item`, `row`), e.g.
`<SortableList className={LIST_CLASSES.list}>` with `<SortableItem className={LIST_CLASSES.item}>`.

**`ListEntry`: a row with a right column.** The most common row of an admin list: what the row is on the left
(`title`, in the medium weight, and `details`, the lines under it in the muted colour) and a right column with the
row's state on top (`status`, badges that wrap right-aligned) and its controls under it (`actions`). Both sides align
to the top: the state stands on the title's line however many detail lines the identity has. With `href` the
title is a link stretched over the whole row, so the row is one box lit on hover with one focus ring, and a muted arrow
sits beside the column: on the state's line when the state stands over controls, otherwise level with the column's
middle, so an icon button beside it shares its line; the arrow and the column are one group, so the arrow never wraps onto a
line of its own. The
column stays above the link: its controls are their own targets, and a click on the gap between them or on the arrow
still opens the row. Pass `linkComponent` for a router's link (it takes `href`, `className` and `children`). On a
phone (below `md`) the column wraps under the identity, right-aligned, and every control is at least the touch target
(44 px). A control that needs room while it is open (an inline answer form) carries `data-row-wide`: the column then
takes the full row width under the identity, its lines starting on the left. `sideLayout="inline"` puts the state
left of the controls on one line instead of over them (a watched repository: a "Readable" badge, then its delete
button): the status first, then the inline control and the menu, right-aligned and wrapping when the line runs out of
room; a `data-row-wide` control still takes the full-width column, and on a phone the line wraps under the identity
with the same 44 px targets. The default, `stack`, keeps the state over the controls. Place the row in a `ListItem`, so
it follows the list's density.

```tsx
<List aria-label="Deploys">
  {deploys.map((deploy) => (
    <ListItem key={deploy.id}>
      <ListEntry
        href={`/deploys/${deploy.id}`}
        linkComponent={Link}
        title={deploy.name}
        details={<><span>{deploy.branch}</span><span>{deploy.startedAt}</span></>}
        status={<ResultBadge tone={TONE_BY_RESULT[deploy.result]}>{deploy.resultLabel}</ResultBadge>}
        actions={<Button variant="ghost" size="icon-sm" aria-label="Retry"><RotateCw /></Button>}
      />
    </ListItem>
  ))}
</List>
```

```tsx
<ListEntry
  sideLayout="inline"
  title={repository.name}
  details={<span>{repository.watchedSince}</span>}
  status={<ResultBadge tone="success">{t.repositories.readable}</ResultBadge>}
  actions={<Button variant="ghost" size="icon-sm" aria-label={t.repositories.stopWatching}><Trash2 /></Button>}
/>
```

**A row that leaves the app: `external`.** A row whose `href` opens a page outside the app (a pull request, a workflow
run, a release on the forge) takes `external`, so it never reads as in-app navigation: the link opens in a new tab with
`rel="noreferrer"` (passed to `linkComponent` too), the theme's external-link icon stands in the arrow's place at the
same size and muted colour, and a visually hidden hint after the title tells a screen reader where it goes ("opens in
a new tab", in brackets after the title). Pass `{ icon, label }` to draw the app's icon and name the destination ("opens in GitHub, new tab"), or
`hint` for the app's own wording (the built-in copy is `notionMessages.en.externalLink`; `describeExternalLink(target)`
returns the hint and `drawExternalLinkIcon(target, className)` the icon, for an app's own external control). `GitHubIcon` is the GitHub
mark, monochrome in `currentColor` and sized like a lucide icon (24 px, size it with `className`), since lucide ships no
brand icons. `ExternalTextLink` is the same for a link inside text: underlined, the icon after its words at 14 px in the
muted colour, a new tab, no referrer, the same hint, so a text link and a row link to the forge look alike. Its text
takes the line's colour (`text-inherit`, the underline stays in `border`), so a link in a red "CI failed" value or a
muted detail line keeps that colour. A row with `href` and no `external` keeps the chevron.

**The hint in the app's language: `ExternalLinkProvider`.** Wrap the app (or a part of it) once in
`ExternalLinkProvider` with `messages={{ newTab, newTabAt }}` (`{destination}` stands for the `label`), and every
`ExternalTextLink` and `ListEntry` with `external` below it announces that copy; a text left out stays English, and a
link's own `hint` still wins. It is a client component; the links stay Server Components, since only their hidden
hint, `ExternalLinkHint`, reads the copy. Put `ExternalLinkHint` (`label`, `hint`) inside an app's own external
control to announce the same text there; `describeExternalLink(target, messages)` returns it as a string.

```tsx
<ExternalLinkProvider messages={{ newTab: t.links.newTab, newTabAt: t.links.newTabAt }}>{children}</ExternalLinkProvider>

<ListEntry
  href={pull.url}
  external={{ icon: <GitHubIcon />, label: "GitHub" }}
  title={pull.title}
  details={<span>#{pull.number}</span>}
  status={<ResultBadge tone="success">{t.pulls.merged}</ResultBadge>}
/>

<p>
  {t.release.publishedIn}{" "}
  <ExternalTextLink href={release.url} icon={<GitHubIcon />} label="GitHub">
    {release.tag}
  </ExternalTextLink>
</p>
```

**Row controls and row state.** A row shows at most one control inline in `actions`: a switch, or the row's one
primary action. Every other action goes into `menu`, a `RowActionsMenu` on the same line: an icon-only "More actions"
button (its name from `label`, English by default) that opens a menu of `actions`, with `destructiveAction` last,
after a separator, in the danger tone. Give the destructive action a `confirm` (`title`, `description`,
`confirmLabel`, `cancelLabel`) and it opens an alert dialog first, running only on the destructive confirm; focus goes
back to the menu button. A destructive `onSelect` that returns a promise (a server action) keeps the dialog open with
both buttons disabled and `confirm.pendingLabel` ("Deleting…") on the confirm button until it settles: it closes on
success and stays open on failure, where the app shows its own error. An action that opens the app's own dialog sets
`opensDialog`, so the menu leaves focus to that dialog; pass `triggerRef` and return focus to the menu button from the
dialog's `onCloseAutoFocus`. Below `md` the menu button itself (44 × 44, 28 × 28 from `md`, the `icon-touch-compact` size, wherever the menu sits), every item, and the confirmation's Cancel and confirm buttons, are the 44 px touch target; an action's `id` renders as
`data-row-action` for browser tests. The menu opens with Enter, Space or ArrowDown, and the arrow keys move between items. A row
with a single action keeps it inline and has no menu. The inline control and the menu button never wrap apart, and on
a phone each is at least the touch target (44 px): pass the switch `size="touch"` (with `className="md:m-0 md:h-4
md:w-[26px]"` for the plain switch on a desktop), since the row never stretches a switch's track. Each fact is said once: a switch is its own on/off state, so no
badge or label repeats it; a `ResultBadge` carries its own icon, so no separate state icon stands next to it.

```tsx
<ListEntry
  title={hook.name}
  details={<span>{hook.url}</span>}
  status={<ResultBadge tone={TONE_BY_RESULT[hook.lastResult]}>{hook.lastResultLabel}</ResultBadge>}
  actions={<Switch size="touch" className="md:m-0 md:h-4 md:w-[26px]" checked={hook.isOn} onCheckedChange={toggle} aria-label={t.hooks.enabled} />}
  menu={
    <RowActionsMenu
      label={t.rows.more}
      actions={[
        { label: t.hooks.test, onSelect: test },
        { id: "replace-token", label: t.hooks.replaceToken, onSelect: openReplaceDialog, opensDialog: true },
      ]}
      triggerRef={menuButton}
      destructiveAction={{
        id: "delete",
        label: t.hooks.delete,
        onSelect: () => deleteHook(hook.id),
        confirm: {
          title: t.hooks.deleteTitle,
          confirmLabel: t.hooks.delete,
          pendingLabel: t.hooks.deleting,
          cancelLabel: t.common.cancel,
        },
      }}
    />
  }
/>
```

**`ResultBadge`: a result in its tone.** A result (passed, failed, skipped, running) as a filled tag in its tone's
colour (`TONE_COLORS`: `success` green, `warning` orange, `danger` red, `muted` gray, `default` the default tag), with
the tone's icon (`RESULT_BADGE_ICONS`: `CircleCheck`, `TriangleAlert`, `CircleX`, `CircleMinus`, `Circle`; pass
`icon` for another) and always a word. The app keeps its own table of which result takes which tone; the theme owns
the colours, so "failed" is red in every list. `isSpinning` marks a run still in progress: the icon (a
`LoaderCircle` unless `icon` is given) spins with `motion-safe:animate-spin`, still for a reader who asked for reduced
motion. `Status` is the ghost counterpart, for a state written in text colour. Every other `span` prop (`data-*`,
`id`, ARIA) reaches the badge, so an app marks it with what it shows and its tests read that; the theme's own
`data-slot`, `data-tone`, `data-color` and `data-spinning` always win.

```tsx
<ResultBadge tone="danger">Failed</ResultBadge>
<ResultBadge tone="muted" isSpinning>Running</ResultBadge>
<ResultBadge tone="success" data-read-status="ok">Read</ResultBadge>
```

**`ListGroup`, `ListGroupHeading`: a sticky group heading.** A heading over a run of rows (a country's days, a month's
entries) that sticks at the top of the scroll container while its rows pass under it, and is pushed away by the next
group's heading. Put the groups straight in the scrolling element and give it no padding: a sticky box sticks at the
scroll container's padding edge, so top padding would leave a strip above the stuck heading. `ListGroup` holds the side
room (`px-2`) and the heading bleeds over it (`-mx-2 px-4`), so the heading spans the whole scrollport and its text
lines up with the rows'. The heading is `text-ui-medium` in `foreground` on the page's `background` with a `border`
line under it, 40 px high; every `ListItem` in the group gets the same scroll margin, so a row scrolled into view
(`scrollIntoView({ block: "nearest" })`) stops below the heading. On a grey card pass `surface="tinted"` to both the
heading and the list: the heading takes `secondary` and its line the page's `background`.

```tsx
<div className="h-full overflow-y-auto">
  {countries.map((country) => (
    <ListGroup key={country.id} asChild aria-labelledby={`country-${country.id}`}>
      <section>
        <ListGroupHeading asChild>
          <h3 id={`country-${country.id}`}>{country.name}</h3>
        </ListGroupHeading>
        <List as="ol" aria-label={`Days in ${country.name}`}>
          {country.days.map((day) => (
            <ListItem key={day.id}>
              <ListRow asChild>
                <button type="button" onClick={() => open(day.id)}>{day.label}</button>
              </ListRow>
            </ListItem>
          ))}
        </List>
      </section>
    </ListGroup>
  ))}
</div>
```

`LIST_CLASSES.group`, `groupHeading` and `tintedGroupHeading` give the same classes to a group the app renders itself.

**`MiniProgress`.** A share with its figure inside the bar, for a table cell or a tile where a figure next to a
`Progress` would collide with it: a 20 px rounded track (`primary/12`) that takes the cell's width (at least 64 px),
filled in `primary` (the link blue in dark, as in `Progress`) or in its `tone`'s colour. `value` is 0–100, clamped
(non-finite reads as 0); `label` is the text inside (default: the rounded percent). The label is drawn twice: in
`foreground` on the track and in the page `background` clipped to the fill, so it reads at any value, also where the
fill's edge crosses a letter, and passes AA on the track and on every fill in both schemes. A label wider than the cell
ends in an ellipsis inside the bar. The bar is Radix's `progressbar`: a string label is its `aria-valuetext` (the amount
is announced, not only the percent), the drawn copies are `aria-hidden`; give it a name with `aria-label`. Slots:
`mini-progress` (with `data-tone`), `mini-progress-indicator`, `mini-progress-label`.

```tsx
<TableCell className="w-24">
  <MiniProgress value={task.costShare} label={formatUsd(task.costUsd)} aria-label={messages.costShare} />
</TableCell>
<MiniProgress value={82} tone="warning" aria-label={messages.budgetUsed} />
```

An app that set a figure in a fixed-width span next to `Progress` (`flex gap-2` + `w-16` + `Progress`) swaps the
pair for one `MiniProgress` and drops the widths.

**`MarkPopover`.** A tag in a palette colour with an icon and a count; a click or Enter opens the design system's
popover listing the entries, Escape or a click outside closes it. It runs on the browser's Popover API (no client
state, no portal): the panel sits in the top layer, so a card's `overflow` never clips it, centred on a phone and
under its mark where CSS anchor positioning is supported. Only phrasing elements, so it fits inside a `<summary>` or
a paragraph; a click on the panel's text does not toggle an enclosing `<details>`, links and buttons inside still
work. The colour means the worst of what it lists; the copy is props.

```tsx
<MarkPopover color="red" icon={TriangleAlert} count={2} label="2 open warnings, show the list"
  heading="Open warnings" closeLabel="Close" buttonData={{ "data-kind": "warnings" }}>
  <span role="listitem">Payment overdue</span>
  <span role="listitem"><a href="/tickets">Tickets to buy</a></span>
</MarkPopover>
```

**`Code` and `CodeBlock`.** `Code` is inline code: the `text-code` style (13/20 mono) in its own red,
`code-foreground` (a shade of the palette `red` that reaches 4.5:1 on its chip), on `secondary`, as in Notion. `CodeBlock` is a `<pre>` for logs and file paths on `muted`, radius 8; long lines scroll sideways, `wrap` wraps
them. With `label` the block is a named region (`role="region"`) that keyboard users can focus and scroll; without it,
plain text. No syntax highlighting. `data-slot="code"` and `data-slot="code-block"` mark the parts.

```tsx
<p>Run <Code>npm ci</Code> first.</p>
<CodeBlock label="Build log" wrap>{log}</CodeBlock>
```

**`CopyButton`.** One value to the clipboard, for a URL, a command or a code the reader pastes elsewhere: a
`secondary` button (any `Button` variant and size) with Lucide's copy icon that turns into a tick and says
`copiedLabel` for two seconds once the browser took the text, announced politely to a screen reader. A refused write
(an insecure page, a denied permission, the document lost focus) turns it into a crossed copy icon that says
`failedLabel` ("Copy failed") for two seconds, announced the same way, so keep the value visible beside it (a
`CodeBlock`) for the reader to select by hand. The value is never part of the button's name. `onCopy(outcome)` tells
the app every press's outcome (`"copied" | "failed"`, type `CopyButtonOutcome`), e.g. to show a toast; `onCopied`
tells it after a copy only. `isIconOnly` shows only the icon for a tight row: the current label stays the button's
name as visually hidden text, and `size` defaults to `icon` (pass `icon-touch-compact` for a 44 px target on a phone).
A client component. `data-slot="copy-button"`, `data-copy-state="idle" | "copied" | "failed"`, `data-copied` while it
says "Copied".

```tsx
<div className="flex items-center gap-2">
  <CodeBlock className="min-w-0 flex-1">{url}</CodeBlock>
  <CopyButton value={url} label="Copy URL" copiedLabel="Copied" />
</div>
```

A short page-level confirmation goes through the theme's `toast`, which reaches the app's `<Toaster />` (import both
from the theme, not from `sonner`, so they share one store):

```tsx
"use client";
import { CopyButton, toast } from "@softure-ai/theme-notion";

<CopyButton
  value={address}
  label="Copy address"
  isIconOnly
  variant="ghost"
  size="icon-touch-compact"
  onCopy={(outcome) => {
    if (outcome === "copied") toast.success("Address copied");
  }}
/>
```

**`HelpTooltip`.** A field's "?" hint: a ghost icon button (Lucide's circle-help) whose tooltip opens on hover, focus,
click and tap, since a phone has no hover. A click opens rather than toggles, so a press during which hover opened the
tooltip still ends with it open (a plain `Tooltip` toggled on click closes again: Radix's trigger closes on every
click). Escape, a press outside, blur and the pointer leaving the button and the tooltip close it. Below `md` the
button is the 44 px touch target. The hint is also rendered hidden under `hintId` (generated when not given), so the
field points to it with `aria-describedby`. `label` names the button ("Help" by default; name the field where it
helps), `side` and `align` place the tooltip, `onOpenChange` tells the app. It brings its own `TooltipProvider`. A
client component. `data-slot="help-tooltip-trigger"` on the button, `data-slot="help-tooltip-hint"` on the hidden hint.

```tsx
<div className="flex items-center gap-1">
  <Label htmlFor="email">Email</Label>
  <HelpTooltip label="Help for Email" hintId="email-hint">The address we send receipts to.</HelpTooltip>
</div>
<Input id="email" type="email" aria-describedby="email-hint" />
```

**`StarRating`.** Stars from 1 to `max` (5 by default), the given ones filled in the palette's yellow and the others in
the muted text colour, in both themes (#2038). Without `onValueChange` it is shown read only: one image a screen reader
names by its value ("4 of 5 stars", "No stars yet" for `null`), sized for a line of text. With `onValueChange` it is a
radio group of stars named by `label`: a click or tap picks one, the arrow keys move the choice and Home and End go to
the ends (one star in the tab order), and the stars up to the hovered one preview the choice. `isClearable` adds a
button after the stars that sets `null`; `size="touch"` gives 44 px targets for a phone; `disabled` freezes it. A value
out of range or not whole is drawn rounded into it. `messages` replaces the texts (`value`, `none`, `star`, `clear`;
`{value}` and `{max}` stand for the numbers). A client component. `data-slot="star-rating"` on the image or the group
(with `data-value`), `star-rating-star` on each star of the picker, `star-rating-clear` on the clear button.

```tsx
<StarRating value={4} />
<StarRating value={rating} label="Your rating" onValueChange={setRating} isClearable size="touch" />
```

**`TableSortHead`.** A sortable column's header for `Table`: a `TableHead` whose content is a ghost button with the
column's name and a chevron for its `direction` (up for `ascending`, down for `descending`, a muted up-down one for
`none`). `aria-sort` is set on the sorted `<th>` only, as the WAI-ARIA sortable table pattern asks. A press calls
`onSortChange` with the next direction: none → descending → ascending → none, or with `cycle="two-state"` descending
⇄ ascending, never back to none (`nextSortDirection(direction, cycle)` gives the same answer). The button is the tab
stop, Enter and Space press it. Hidden text inside the button says what a press does ("Sort descending", "Sort
ascending", "Remove sorting" by default); `label` replaces it with the app's copy, while the visible column name
stays the start of the button's name. `align="end"` fits a right-aligned column of amounts; other `<th>` props pass
through, `buttonClassName` reaches the button. The sorting itself stays in the app, on the client or the server;
`sortRows(rows, key, direction, compare?)` sorts an array in memory into a new one, stable in both directions (equal
rows keep their order), empty values last, numbers, dates and booleans by value and strings with numeric,
case-insensitive collation; `key` is a property name or an accessor. A client component.
`data-slot="table-sort-head"` with `data-sort` on the `<th>`, `data-slot="table-sort-button"` on the button,
`data-slot="table-sort-label"` on the hidden text.

```tsx
const [sort, setSort] = useState<{ key: "number" | "amount"; direction: SortDirection }>({ key: "amount", direction: "descending" });
const directionOf = (key: typeof sort.key): SortDirection => (sort.key === key ? sort.direction : "none");
const rows = sortRows(invoices, sort.key, sort.direction);

<Table>
  <TableHeader>
    <TableRow>
      <TableSortHead direction={directionOf("number")} onSortChange={(direction) => setSort({ key: "number", direction })}>
        {messages.number}
      </TableSortHead>
      <TableSortHead align="end" direction={directionOf("amount")}
        onSortChange={(direction) => setSort({ key: "amount", direction })}
        label={messages.sortLabel[nextSortDirection(directionOf("amount"))]}>
        {messages.amount}
      </TableSortHead>
    </TableRow>
  </TableHeader>
  <TableBody>{rows.map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} />)}</TableBody>
</Table>
```

**`TableViewSettings`, `applyColumnVisibility`, `useTableColumns`.** A table's view settings, as Notion's
"Properties" menu: a ghost icon button (Lucide's sliders, `label` names it, "View settings" by default) for the
table's toolbar opens a panel with a heading, the shown columns under "Shown in table" with "Hide all", and the hidden
ones under "Hidden in table" with "Show all" (a group only when it has columns, a bulk button only when it changes
something). Each row is the column's name and a `Switch` named by it; a click anywhere on the row toggles it, and below
`md` the row and the button are 44 px touch targets. `columns` is `{ id, label, isVisible, canHide? }[]` in the table's
order; `onChange(nextVisibleIds)` gets the ids to show in that order. A column with `canHide: false` (the selection
checkbox, the title) keeps its switch on and disabled and stays through "Hide all". With `canReorder` the shown
columns get a drag handle (`SortableList`, so Space, the arrow keys and Space move one by keyboard), and
`onReorder(nextOrder)` gets every id: the shown ones in their new order, the hidden ones in their slots. Tab moves
between the switches, Escape closes the panel and returns focus to the button. `messages` replaces the panel's copy
(`trigger`, `title`, `shown`, `hidden`, `showAll`, `hideAll`, `reorder`); `align`, `open`, `defaultOpen` and
`onOpenChange` as on `Popover`.

`applyColumnVisibility(definitions, visibleIds, order?)` returns the definitions to render: the visible ones, in
`order` when given (ids it does not name after, in their own order). `useTableColumns({ columns, store })` keeps the
state for one table: `columns` are `{ id, label, canHide?, isVisibleByDefault? }`, and `store` is the app's choice
(local storage, the URL, its settings API) as `{ load(): { visible, order } | null, save(state) }`. It renders the
defaults first and calls `load` once after mount, so a store reading browser storage never breaks hydration; stored ids
no longer defined are dropped, new columns take `isVisibleByDefault` (`true` by default), and `save` gets every change.
It returns `columns`, `onChange`- and `onReorder`-ready `setVisibleIds` and `setOrder`, `visibleIds`, `order` and
`reset`. Client components. `data-slot="table-view-settings-trigger"` on the button,
`data-slot="table-view-settings"` on the panel, `data-group="shown" | "hidden"` on its groups, `data-column` on every
row.

```tsx
const COLUMNS = [
  { id: "number", label: t("invoices.number"), canHide: false },
  { id: "client", label: t("invoices.client") },
  { id: "notes", label: t("invoices.notes"), isVisibleByDefault: false },
];

const view = useTableColumns({
  columns: COLUMNS,
  store: {
    load: () => readJson(localStorage.getItem("invoices.columns")),
    save: (state) => localStorage.setItem("invoices.columns", JSON.stringify(state)),
  },
});
const shown = applyColumnVisibility(DEFINITIONS, view.visibleIds, view.order);

<TableViewSettings
  label={t("invoices.viewSettings")}
  columns={view.columns}
  onChange={view.setVisibleIds}
  canReorder
  onReorder={view.setOrder}
/>
```

**`DatePicker`, `DateTimePicker`.** A day, or a local date and time, picked in the theme's look instead of the
browser's native date and time inputs. The trigger has the `Input` look (the 44 px touch height below `md`), a calendar
icon, the value in the app's `locale` (`en-US` by default: "Nov 26, 2026", "Nov 26, 2026, 9:30 AM") or the
placeholder, and the app's `timeZone` as a muted suffix. It opens a `Popover` with a month calendar that follows the
WAI-ARIA date picker pattern: a `grid` labelled by the month, focus on the chosen day (else today in `timeZone`),
arrows by day and week, Page Up/Down by month (with Shift by year), Home/End to the week's edges, Enter or Space to
choose, Escape to close; `aria-selected` on the chosen day, `aria-current="date"` on today, the week from
`weekStartsOn` (Monday by default). Days outside `min` / `max` are disabled, and the keys and the month buttons stay
inside them. `DateTimePicker` adds an hours and a minutes field (native selects with the field look, so a phone opens
its own wheel), the minutes by `minuteStep` (1 by default; 5 or 15 are common), and a Done button; the time field
waits for a day, a first day starts at `defaultTime` (`09:00`), a new day keeps the chosen time, and a time outside
`min` / `max` moves to the nearest allowed one. `DatePicker` closes when a day is chosen.

The value is a string with no zone: `YYYY-MM-DD` for `DatePicker`, `YYYY-MM-DDTHH:mm` (core's `LocalDateTime`) for
`DateTimePicker`, controlled (`value`, `onValueChange`, `null` for none) or not (`defaultValue`); a value that is not
one of those counts as none. With `name`, a hidden input carries it, so a server action form needs no client state.
The app turns it into an instant with core's `getLocalDateTimeInstant(value, timeZone)` after `isLocalDateTime`.
`open`, `defaultOpen` and `onOpenChange` drive the popover; the trigger takes a button's props (`id` for a `Label`,
`aria-invalid`, `aria-describedby`, `disabled`); name it with a `Label`, not `aria-label`, which would hide the shown
value from its name. `messages` replaces the English copy (`notionMessages.en.datePicker`).
A client component. `data-slot="date-picker-trigger"`, `date-picker-value`, `date-picker-time-zone`,
`date-picker-calendar`, `date-picker-caption`, `date-picker-grid`, `date-picker-time`; each day button carries
`data-day="YYYY-MM-DD"`.

```tsx
<Label htmlFor="publish-at">Publish at</Label>
<DateTimePicker
  id="publish-at"
  name="publishAt"
  locale="pl-PL"
  timeZone="Europe/Warsaw"
  min={nowInWarsaw}
  minuteStep={15}
/>
```

**`Prose`.** A long read whose elements the app does not draw itself, such as Markdown rendered to HTML (a help page,
a documentation article, a CMS body): headings take `heading-1` to `heading-3` with more room above than below,
paragraphs the `body` style, lists their markers in the quiet foreground, links the `link` colour underlined, inline
code the `Code` look and a `pre` block the `CodeBlock` look, quotes and rules a quiet `border` line, and a table the
`ui` size with lines between rows (a wide one scrolls inside its block). The blocks share one rhythm, with none before
the first or after the last. Put the page's title in a `PageHeader` above it. `asChild` keeps the app's element (an
`article`); `PROSE_CLASSES` gives the same classes to a wrapper the app styles itself. Pass HTML only from content the
app trusts (its own files), never a visitor's text. `data-slot="prose"`.

```tsx
<PageHeader title={doc.title} description={doc.description} />
<Prose asChild>
  <article dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.body) }} />
</Prose>
```

**`UpdatePrompt`.** The offer to reload into a new build, for an installed app on `@softure-ai/pwa`: a floating
`Alert` at the bottom of the screen (`shadow-menu`, at most `max-w-md`), padded by the safe-area insets so it clears a
phone's home indicator and notch, with a reload `Button` at the touch height (`md:h-7` on a desktop). It is a polite
`status`, not an `alert`, so it never interrupts a screen reader. It draws nothing until `open`. The copy is props,
keyed like `pwaMessages.en.update`; `data-slot="update-prompt"` marks the root.

```tsx
const { isUpdateReady, activate } = useServiceWorkerUpdate(); // @softure-ai/pwa/react
<UpdatePrompt open={isUpdateReady} onReload={activate} {...messages.update} />
```

**`InstallBar`.** The offer to install the app on a phone, for an app on `@softure-ai/pwa`: a floating `Alert` like
`UpdatePrompt` (bottom of the screen, inside the safe-area insets, `max-w-md`), with the browser's install `Button` at
the touch height for `offer="browser_prompt"`, or the two iOS steps with their icons (Share, then Add to Home Screen)
for `offer="ios_steps"`, and a ghost close `Button` at `icon-touch` (`md:size-7` on a desktop) labelled by `close`. It
is a polite `status` and draws nothing for `offer="none"`. The copy is props, keyed like `pwaMessages.en.install`:

```tsx
const { offer, install, close } = useInstallOffer({ app: "fire" }); // @softure-ai/pwa/react
<InstallBar offer={offer} onInstall={() => void install()} onClose={close} {...messages.install} />
```

**`PullToRefresh`.** The pull down to refresh of an installed app on `@softure-ai/pwa`, where the browser has none of
its own: a round `bg-popover` chip (`size-10`, `shadow-menu`) that starts just above the top edge, inside the
safe-area inset, and slides down by `distance` with the finger, fading in until `thresholdPx`; its refresh icon turns
with the pull, takes the primary colour once a release would refresh (`phase="ready"`) and spins while `refreshing`. Fixed and `pointer-events-none`, so it
never takes a tap. The phase's copy is a polite `status` (screen readers only); it draws nothing while `idle`. The
copy is props, keyed like `pwaMessages.en.pullToRefresh`; `data-slot="pull-to-refresh"` and `data-phase` mark the root.

```tsx
const pull = usePullToRefresh(); // @softure-ai/pwa/react: on in the installed app, reloads the page on release
<PullToRefresh {...pull} {...messages.pullToRefresh} />
```

**`LaunchScreen`.** What an installed app on `@softure-ai/pwa` shows from its first byte until the page arrives,
streamed at once from the root `app/loading.tsx`: full screen on the theme's `background` (light and dark), the app's
icon (`size-16`, `rounded-2xl`, decorative), its name, a `Progress` (`w-48`) named by `label`, and the percentage
(hidden from screen readers: the bar reports the value). It renders at 0; the inline `script`
(`buildLaunchProgressScript()` from `@softure-ai/pwa`) moves the bar's value, its indicator and the percentage through
`data-slot="progress"`, `progress-indicator` and `launch-screen-percent`, and stops once the page replaced the screen:

```tsx
// app/loading.tsx
import { buildLaunchProgressScript, ICONS_PATH } from "@softure-ai/pwa";
const ICON = `${ICONS_PATH}/icon-192.png`; // the manifest's icon, drawn by the icon route
const SCRIPT = buildLaunchProgressScript();
export default function Loading() {
  return <LaunchScreen name={messages.app.name} iconSrc={ICON} label={messages.pwa.launch.label} script={SCRIPT} />;
}
```

**`TopLoadingBar`.** The wide-screen counterpart of `LaunchScreen`: a `Progress` fixed to the top edge (`inset-x-0
top-0 z-50`), 2 px high, square, on a transparent track and `pointer-events-none`, so the page under it stays usable
while a route loads. Named by `label`; `value` (0–100) when the app knows the progress, otherwise it is indeterminate:
a third of the track sliding across it for ever (still, full and half-opaque with reduced motion). The inline `script`
(`buildLaunchProgressScript({ rootSlot: "top-loading-bar" })` from `@softure-ai/pwa`) gives it the launch counter's
values where the browser runs it, a streamed first load; its first value makes the bar determinate. A client-side
navigation never runs a script React inserts, so there the bar keeps sliding. Any `Progress` without a `value` is
indeterminate the same way.

**`RouteLoading`.** The loading state for the root `app/loading.tsx`, picked in the browser, so reading the request
(which makes static pages dynamic) is not needed: it streams both `LaunchScreen` and `TopLoadingBar` and CSS shows
the launch screen below `md` or in an installed app (`display-mode: standalone`), the top bar on a wide screen in a
browser tab (`md` and `display-mode: browser`). Each takes its own counter script:

```tsx
// app/loading.tsx
import { buildLaunchProgressScript, ICONS_PATH } from "@softure-ai/pwa";
const LAUNCH_SCRIPT = buildLaunchProgressScript();
const BAR_SCRIPT = buildLaunchProgressScript({ rootSlot: "top-loading-bar" });
export default function Loading() {
  return (
    <RouteLoading
      name={messages.app.name}
      iconSrc={`${ICONS_PATH}/icon-192.png`}
      label={messages.pwa.launch.label}
      launchScript={LAUNCH_SCRIPT}
      barScript={BAR_SCRIPT}
    />
  );
}
```

An app that enforces a nonce-based Content-Security-Policy (`@softure-ai/security/csp`) passes the request's nonce,
or the policy blocks both counters; reading the request renders the loading state per request:

```tsx
export default async function Loading() {
  const nonce = getCspNonce(await headers()); // @softure-ai/security/csp, next/headers
  return <RouteLoading {...props} launchScript={LAUNCH_SCRIPT} barScript={BAR_SCRIPT} nonce={nonce} />;
}
```

An app with a local top bar and a stand-in script object for `launchProgress` drops both for `RouteLoading` (or
`TopLoadingBar` with `rootSlot`).

**`UploadField`, `UploadList`, `UploadItem`.** A file upload control that holds no files and sends nothing: the app,
or its transport (e.g. `@softure-ai/files`), keeps the list and does the uploading. `UploadField` is a `Field` with a
`label` (and optional `description` and `error`) around a dashed area: a touch-sized `Button` opens the native
`<input type="file">` (`accept`, `multiple` and `capture` passed through, so a phone offers its files, photos and
camera), and from `md` up files can also be dropped on the area, which highlights while they are dragged over it. Each
pick or drop goes to `onFilesSelected(files)`: only the files matching `accept` (the picker enforces it, a drop is
checked by extension and MIME type), the first one without `multiple`; dropped files that do not match go to
`onFilesRejected`. `UploadList` is the named `ul`; `UploadItem` draws one `UploadFileItem` (`{ id, name, size, state,
progress?, error? }`): the name, the size by `locale` (`formatFileSize`, decimal steps, e.g. "52.4 MB"; a plain function, safe to call in a Server Component), the state as
a `Status` word (`queued` gray, `uploading` blue, `paused` orange, `done` green, `failed` red), a determinate
`Progress` while uploading or paused, and under a failed row its `error`. Buttons show with their callbacks, each
called with the item: Retry on a failed row (`onRetry`), Pause while uploading (`onPause`), Resume when paused
(`onResume`) and Remove in every state (`onRemove`). Copy is `notionMessages.en.upload` (`{name}` is the file's
name); `messages` replaces any of it.

`UploadSummary` takes the same `items` and draws the upload as a whole, for over the list: "{done} of {total} uploaded",
each open count that is not zero as a `Status` in its state's colour (uploading, queued, paused, failed), and one
`Progress` of the bytes sent (done files whole, an uploading or paused file by its `progress`; by files when every file
is empty), filled green with `data-complete` once every file is done. It is a `role="group"` named by `summaryLabel`,
the bar named the same; nothing renders for an empty list. Its copy is the `summary*` keys of
`notionMessages.en.upload` (`{done}`, `{total}`, `{count}`).

```tsx
<UploadSummary items={uploads.items} />
<UploadField label="Videos" accept="video/*" multiple onFilesSelected={(files) => uploads.add(files)} />
<UploadList label="Files">
  {uploads.items.map((item) => (
    <UploadItem key={item.id} item={item} onRetry={uploads.retry} onPause={uploads.pause} onResume={uploads.resume} onRemove={uploads.remove} />
  ))}
</UploadList>
```

**`VoiceRecorder`.** A recorder for a page that asks someone to read a text aloud (a voiceover, a dictated note). It
holds one take and sends nothing itself: `onSend(take, { signal, onProgress })` is the app's send (e.g. in chunks to
`@softure-ai/files`, resumed after a lost network) and answers `{ ok: true }` or `{ ok: false, error }`; a failed send
shows the error with Send again (the same take), and `onSent(take)` follows a sent one. `prompt` is shown large above
the controls (the sentence to read). Record opens the microphone with the browser's echo cancellation, noise
suppression and automatic gain off and 48 kHz mono asked for (`buildVoiceConstraints`), counts down
`countdownSeconds` (default 3) with the level meter running, records in the best format the browser offers
(`pickVoiceRecordingFormat`: ALAC in MP4 on Safari, PCM in WebM on Chrome, then Opus, then AAC) and stops into a take
to listen to (`<audio controls>`), send or record again. A `VoiceTake` is `{ blob, mimeType, fileType, extension
(m4a or webm), seconds }`. Once allowed, the connected microphones are listed (a picker when there are two or more);
the choice is remembered in `localStorage` under `storageKey` and used while it stays connected. A refused microphone
says why (`classifyMicrophoneError`: denied, no microphone, busy, failed), as do a browser without `MediaRecorder` and
an empty take. Copy is `notionMessages.en.voiceRecorder`; `messages` replaces any of it. `media` takes fakes of the
browser's parts in tests (`VoiceRecorderMedia`; `createBrowserVoiceMedia()` by default).

```tsx
<VoiceRecorder prompt={sentence.text} onSend={(take, { signal, onProgress }) => uploads.send(new File([take.blob], `take.${take.extension}`, { type: take.fileType }), { signal, onProgress })} />
```

**`VideoPlayer`.** A video with the theme's own controls instead of the browser's, for a page that pins things to
seconds of it (notes on a draft). It plays inline (`playsInline`: an iPhone keeps the page around it, never a fullscreen
takeover). Under the video: marks (`marks`: `{ id, seconds, label }`) in a row above the timeline, each a button that
moves the video to its second and calls `onMarkSelect(mark)`; the timeline, a `role="slider"` to tap or drag (pointer
capture, `touch-action: none` on the track only, so the page still scrolls around it; Home and End jump to the ends);
then back, play or pause, forward (`stepSeconds`, default 1), the time and the length in tenths (`formatVideoTime`:
`0:03.4`) and the app's `actions` at the end of the row. A click on the video plays or pauses; space plays or pauses
and the arrows step anywhere in the player except in a text field (a focused button keeps its own space). Below `md`
every control is a 44 px target; the controls keep the screen's left, right and bottom safe areas. The player keeps no
load rules of its own: `videoRef` hands the app the `<video>` element (to pause it, seek it or load it again),
`onError` and `onLoadedData` are the element's, and `alert` shows the app's message under the video. `onTimeChange`
follows the shown second. Copy is `notionMessages.en.videoPlayer`; `messages` replaces any of it. Helpers:
`formatVideoTime`, `getTimelineSeconds`, `getTimelinePercent`, `clampVideoSeconds`.

```tsx
<VideoPlayer
  src={draft.url}
  label="Draft"
  videoRef={video}
  marks={notes.map((note) => ({ id: note.id, seconds: note.seconds, label: note.text }))}
  actions={<Button size="icon-touch-compact" aria-label="Add a note" onClick={() => { video.current?.pause(); openNote(video.current?.currentTime ?? 0); }}><Plus /></Button>}
/>
```

**`DocumentViewer`, `DocumentList`, `DocumentRow`.** Documents shown inside the page, never in a new browser window
(which an installed iOS app cannot come back from offline). `DocumentViewer` is a full-screen `Dialog` with the
title, the page count, zoom out and in (50 % to 300 % of the fitted width, `DOCUMENT_ZOOM_STEPS`) and a 44 px close
button. On a touch screen it handles the document like a phone's photo viewer (`useDocumentGestures`): one finger
drags it in any direction and glides on after a flick, two fingers pinch it between 50 % and 300 % around the point
between them (scaled live, then drawn again sharp at the new zoom, and the buttons step on from there), and a double
tap zooms to 200 % on the tapped point or back to the fitted width. The scroll area takes every touch itself
(`touch-action: none`, Safari's `gesturestart` refused), so the page under the viewer never zooms or scrolls instead;
a mouse, the wheel and the keyboard keep the browser's own scrolling. A page wider than the screen scrolls to both of
its edges. The plain parts are exported for an app or a test: `clampDocumentZoom`, `getNextZoomStep`,
`getDoubleTapZoom`, `getPinchZoom`, `getScrollForFocus`, `getPinchTransform`. Its `source` is `{ blob }` (a copy kept on the device, e.g. `createKeptFiles(...).find(url)` of
`@softure-ai/pwa`, shown with no network) or `{ url }` (fetched with the page's cookies, or by `fetchFile`). By
`contentType`, a PDF's pages are drawn one under the other into canvases by pdf.js (`pdfjs-dist`, Apache-2.0),
loaded only when the first PDF opens and run on the main thread, so there is no worker URL to configure; an image
shows from an object URL; another type, a broken file or a failed fetch shows a message instead of a blank screen.
`loadPdfEngine` takes another `PdfEngine` (`open(bytes)` → `{ pageCount, renderPage(page, canvas, width), destroy }`).
Call `loadPdfjsEngine()` once while online (e.g. when a page with documents opens): its chunks are ordinary build
files, so a service worker that keeps `/_next/static/` has them for an offline open later. `DocumentRow` is one
`li` of a `DocumentList`: an icon by type (`getDocumentKind`), the title as a touch-sized button that calls `onOpen`,
the size, an "available offline" mark with `isOffline`, the app's `details` (e.g. "Confirmation · from e-mail · added
18 Nov", which wraps under the title on a narrow row), and `actions` (buttons only; they never shrink) after it. Every text has a
`messages` override (`notionMessages.en.document`).

```tsx
const [opened, setOpened] = useState<Doc | null>(null);
<DocumentList label="Documents">
  {docs.map((doc) => (
    <DocumentRow key={doc.id} title={doc.name} contentType={doc.type} size={doc.size} isOffline={doc.isKept} onOpen={() => setOpened(doc)} />
  ))}
</DocumentList>
<DocumentViewer
  open={opened !== null}
  onOpenChange={(open) => !open && setOpened(null)}
  title={opened?.name ?? ""}
  contentType={opened?.type ?? ""}
  source={opened === null ? null : opened.blob !== null ? { blob: opened.blob } : { url: opened.url }}
/>
```

**`FileInput`.** The file picker of a form row, where `UploadField`'s dropping area is too large (one font, one
logo). A button at the height of `Input` and the default `SelectTrigger` (28 px) and, beside it, the chosen file's name
or "No file chosen", all in the app's words: `notionMessages.en.fileInput` (`choose`, `chooseMany` with `multiple`,
`none`, `count` for several files with `{count}`), replaced through `messages`. The native `<input type="file">` stays
in the page, visually hidden but focusable: `FieldLabel htmlFor` and the button open it, the keyboard reaches it (the
button draws its focus ring and its invalid border), and a test uploads to it. `accept`, `multiple`, `disabled`,
`name`, `aria-invalid` and `aria-describedby` reach the input; `onFilesSelected(files)` gets each pick and the input is
cleared, so picking the same file again is a change too. `fileName` shows the app's own name instead (e.g. the file
uploaded last; `null` for none).

```tsx
<Field>
  <FieldLabel htmlFor="logo">Logo</FieldLabel>
  <FileInput id="logo" accept=".svg,.png" fileName={logo?.name ?? null} onFilesSelected={([file]) => upload(file)} />
  <FieldDescription>An SVG or a PNG.</FieldDescription>
</Field>
```

**`FormGrid`.** Fields side by side (`columns` 1, 2 or 3 from `md` up, one column below; 2 by default) whose parts
line up across the columns: each child `Field` spans `rows` rows of the grid (3 by default: label, control, hint) and a
vertical field lays its parts out on those shared rows (CSS subgrid), so a label or hint that wraps in one column
moves the whole row down together. A field with more parts passes more `rows`, or wraps the extra parts (an error, a
reset button) in one element; a horizontal field (a `Switch` with its label) keeps its own layout in the same area.
In a form, use the controls at their default size: `Input`, `SelectTrigger` and `FileInput` are all 28 px high
(`SelectTrigger size="sm"` is 24 px, for toolbars).

```tsx
<FormGrid>
  <Field>
    <FieldLabel htmlFor="font">Font</FieldLabel>
    <Select>…</Select>
    <FieldDescription>Picked from the uploaded fonts.</FieldDescription>
  </Field>
  <Field>
    <FieldLabel htmlFor="weight">Weight</FieldLabel>
    <Input id="weight" type="number" />
    <FieldDescription>From 100 to 900.</FieldDescription>
  </Field>
</FormGrid>
```

**`SortableList`.** A list whose rows are reordered by dragging, built on the headless `@dnd-kit/core` and
`@dnd-kit/sortable`. On a touch screen a long press (`holdDelay`, 500 ms) lifts a row; moving more than `tolerance`
(8 px) before that scrolls instead, and a tap still activates the row. A mouse drags the same way; from the keyboard
Space or Enter picks the focused row up, the arrows move it, Space or Enter drops it and Escape cancels. The row only
moves up and down. The lifted row floats on `accent-strong` with `shadow-menu` above its siblings and carries
`data-dragging`; every row has `touch-manipulation select-none` and no long-press callout. The order stays with the
app: `items` are the rows' ids in order, and `onReorder(next, { id, from, to })` gets the new order on a drop.
`dragBy="handle"` leaves the row alone and drags only by a `SortableHandle` (a ghost grip button, for a desktop list;
a mouse starts at once there; 24 × 24 from `md`, the 44 × 44 touch target below it). `reveal="hover"` on the handle shows the grip, as Notion does, only while its row is
hovered, has focus within or is lifted, under a fine pointer; a touch screen, which has no hover, always shows it. The
hidden grip keeps its place, its tab stop and its hit area (only its opacity changes), and every `SortableItem`
carries `group/sortable-item` for it, so the app adds no class. A screen reader hears the `instructions` on the row (or handle) and the
`announcements` while it moves: strings with `{item}`, `{position}` and `{total}`, where `getItemLabel(id)` names the
row (the id by default). `data-slot="sortable-list"`, `sortable-item` (with `data-id`), `sortable-handle` and
`sortable-activator` mark the parts.

`dragBy="activator"` lifts a row only from the app's own element wrapped in `SortableActivator` (the row's button,
not its unfolded details), with the same hold; the element keeps its click and keys. The keyboard still picks up the
focused row, so the row stays focusable next to the button: Space and Enter on the button keep meaning "open". A key
pressed on any control inside a row stays with that control in every mode. `disabled` on the list makes it read-only
(no row lifts by touch, mouse or keyboard, the drag attributes go, the rows keep their own handlers, `data-disabled`
marks them); `disabled` on a `SortableItem` holds one row and wins over the list's. `group` on a `SortableItem` keeps
a lifted row among rows of the same group (by pointer and keyboard); rows without a group form one together.
`onDragStart(id)`, `onDragEnd(id, move | null)` (every drop; `null` when the order stayed) and `onDragCancel(id)`
follow the drag, and the list carries `data-sorting` while a row is lifted (`group-data-[sorting]:hidden` on a row's
secondary content with `group` on the list). `as="ol"` renders a numbered list; children that are not a
`SortableItem` (an empty-state `<li>`) stay in place. The click that ends a mouse drop never reaches the row.

```tsx
<SortableList label="Shopping list" items={ids} onReorder={(next) => setIds(next)}
  getItemLabel={(id) => byId[id].name} announcements={{ pickedUp: t("sort.pickedUp") }}>
  {ids.map((id) => (
    <SortableItem key={id} id={id} className="flex h-row-height items-center gap-2 px-2">
      <Link href={`/items/${id}`}>{byId[id].name}</Link>
    </SortableItem>
  ))}
</SortableList>

<SortableList label="Columns" items={columns} onReorder={setColumns} dragBy="handle">
  {columns.map((id) => (
    <SortableItem key={id} id={id} className="flex items-center gap-1 px-1">
      <SortableHandle label="Move column" reveal="hover" />
      {id}
    </SortableItem>
  ))}
</SortableList>

<SortableList label="Day" as="ol" items={ids} onReorder={setIds} dragBy="activator" disabled={isReadOnly}
  onDragStart={() => navigator.vibrate?.(10)} className="group">
  {ids.map((id) => (
    <SortableItem key={id} id={id} group={byId[id].isStop ? "stops" : "to-fit"}>
      <SortableActivator>
        <button type="button" onClick={() => toggle(id)}>{byId[id].name}</button>
      </SortableActivator>
      {openId === id ? (
        <div className="group-data-[sorting]:hidden">
          <DetailTable label="Details" rows={byId[id].details} />
        </div>
      ) : null}
    </SortableItem>
  ))}
  {ids.length === 0 ? <li className="text-muted-foreground">Nothing planned</li> : null}
</SortableList>
```

**`Board`.** A Kanban board: columns with a heading and a count, whose cards are dragged inside a column and from one
column to another, on the same `@dnd-kit` base and with the same sensors as `SortableList` (a long press on a touch
screen, `holdDelay` and `tolerance`; a mouse; the keyboard). `columns` are `{ id, label, items }` in order, the
cards' ids in each; the order stays with the app, and a drop that moves a card calls `onMove({ id, fromColumn,
toColumn, fromIndex, toIndex })`, where `toIndex` is the card's place in `toColumn` after the move;
`applyBoardMove(order, move)` returns the new `{ [columnId]: ids }` without changing the input. `renderCard(id,
columnId)` draws a card's content; the board wraps it in the card (`rounded-md border bg-card`, focusable in `row`
mode) and renders it again for the copy that follows the pointer (`accent-strong` with `shadow-menu`), while a dashed
slot of the card's size shows where it would land, already in the target column during the drag. From the keyboard
Space or Enter picks the focused card up, the up and down arrows move it inside its column, the left and right arrows
move it to the next column that takes it (at the same place, or the end of a shorter column), Space or Enter drops it
and Escape puts it back. A screen reader hears the `instructions` on the card and the `announcements` while it moves:
strings with `{item}`, `{column}` (the column's heading), `{position}` and `{total}`.

`accepts(id, fromColumn)` on a column refuses cards from other columns (a derived column), and `disabled` on a column
makes it read-only (its cards do not lift and nothing lands in it); while a card is lifted, a column that refuses it
fades (`data-refusing`), takes no drop and the keyboard skips it. A card always goes back to its own column, and
reordering inside a column is not asked of `accepts`. `disabled` on the board lifts no card. `dragBy` (`row`,
`handle`, `activator`) works as in `SortableList`, with `SortableHandle` and `SortableActivator` inside `renderCard`.
`layout="scroll"` (the default) keeps the columns (`w-72`) in a row inside the board's own horizontal scroller, so the
page never scrolls sideways; `layout="stack"` stacks them full width below `md`. `renderColumnFooter(columnId)` adds
content under a column's cards (an "Add a card" button), `emptyText` names an empty column, `columnClassName` and
`cardClassName` style every column and card, and `onDragStart`, `onDragEnd(id, move | null)` and `onDragCancel`
follow the drag; the board carries `data-sorting` while a card is lifted. `data-slot="board"`, `board-column` (with
`data-column`), `board-column-header`, `board-column-count`, `board-column-list`, `board-column-empty`, `board-card`
(with `data-id` and `data-column`) and `board-card-overlay` mark the parts.

**Sections, a header slot and the fill layout.** A column takes `sections` instead of `items`: `{ id, label, header,
items, isOpenInitially? }`, each a fold whose header is a chevron button (`aria-expanded`, named by `label`) followed by
the app's `header` node (a title, a chip, a `done/total` count, a link), with the section's cards under it. A section
is folded unless `isOpenInitially` (read on its first render); the chevron, or a click on the header's free space,
folds and opens it, while a control inside the header keeps its own click. A folded section renders no cards, so they
take no drop and the keyboard skips them; a card dropped on a section's header (folded or open) lands at the section's
end, and the header lights (`data-over`) while it is the target. The column count is the number of cards in all its
sections. The keyboard's up and down arrows walk the column's open sections in order, and left and right count the
card's place over a column's open cards. `onMove` then carries `fromSection` / `toSection` with the indexes inside the
section, and `applyBoardColumnsMove(columns, move)` returns the columns after a move (sections included) without
changing the input. A screen reader hears `pickedUpInSection`, `movedInSection` and `droppedInSection`, which add
`{section}` (the section's `label`). `renderColumnHeader(columnId)` adds content at the top of a column, under its
heading and count (a primary "Send these" button). `layout="fill"` shares the row equally between the columns from
`xl`, with no scroller of its own, and stacks them below `xl`. `hidden` on a column leaves it out; the keyboard's left
and right also skip a column the app hides with CSS (its own tabs on a phone). `data-slot="board-column-sections"`,
`board-section` (with `data-section` and `data-open`), `board-section-header`, `board-section-toggle`,
`board-section-title`, `board-section-list` and `board-column-header-slot` mark the parts.

A section can be a card and move as a whole. `variant: "card"` on a section (or `sectionVariant="card"` on the board,
which a section's own `variant` overrides) draws it as a bordered, rounded `bg-card` surface with its header and its
cards slightly inset; folded, the card is its header. With `onMoveSection` on the board, a column with
`sectionsMovable` gets a drag handle in each section's header (`SortableHandle` look, named by `sectionHandleLabel`,
default `Move {section}`): the mouse drags a section by it (with the board's hold or distance), a long press lifts it
on a touch screen, and the keyboard picks it up with Space or Enter, moves it with up and down among the column's
sections and with left and right to the next column that takes it, at the same place or the column's end (Escape
cancels). A column takes sections from another column when it has `sectionsMovable` and its `acceptsSection(id,
fromColumn)` agrees (without it, every one); a read-only column takes none and fades like a column refusing a card,
and so does a column of cards unless it opts in. While lifted, the section leaves a dashed slot of its own size and a copy follows the pointer.
`onMoveSection({ id, fromColumn, toColumn, fromIndex, toIndex })` counts among the column's sections, and
`applyBoardSectionMove(columns, move)` returns the columns after it without changing the input; the section keeps its
fold in its new column. A screen reader hears `sectionPickedUp`, `sectionMoved`, `sectionDropped` and
`sectionCancelled` (`{section}`, `{column}`, `{position}`, `{total}`), and the handle is described by
`sectionInstructions`. Card drags inside sections work as before. `data-variant="card"` on `board-section`,
`board-section-handle` and `board-section-overlay` mark the new parts.

```tsx
<Board label="Planning" columns={columns} sectionVariant="card"
  onMove={(move) => setColumns((current) => applyBoardColumnsMove(current, move))}
  onMoveSection={(move) => setColumns((current) => applyBoardSectionMove(current, move))}
  renderCard={(id) => <Link href={`/items/${id}`}>{byId[id].name}</Link>} />
// columns: [{ id: "backlog", label: t("backlog"), sectionsMovable: true, sections: [{ id, label, header, items }] }, …]
```

A column of cards can take a whole section, so a section's cards join an ordered list of cards (a queue ordered card
by card across parents): `takesSections: true` on it, or an `acceptsSection(id, fromColumn)` on it, which also narrows
which sections it takes. While a section is over that column, a dashed `board-section-slot` stands between its cards
where the section's cards would start (in an empty column, in place of the empty text); the section itself stays in its
own column until the drop. The keyboard's left and right reach the column at the same place or its end, up and down
move the slot among its places, and the announcements count those places (the cards plus the slot). The drop calls
`onMoveSection` with `toIndex` counted among the column's cards, and `applyBoardSectionMove` inserts the section's
cards into the column's `items` there and removes the section from its column. Card drags into and out of that column
work as before.

```tsx
// columns: [{ id: "backlog", label: t("backlog"), sectionsMovable: true, sections }, { id: "queue", label: t("queue"), takesSections: true, items: queue }]
```

```tsx
<Board label="Planning" columns={[
    { id: "backlog", label: t("backlog"), items: order.backlog },
    { id: "next", label: t("next"), items: order.next },
    { id: "ordered", label: t("ordered"), items: order.ordered, accepts: () => false },
  ]}
  onMove={(move) => setOrder((current) => applyBoardMove(current, move))}
  getItemLabel={(id) => byId[id].name} layout="stack"
  renderCard={(id) => <Link href={`/items/${id}`}>{byId[id].name}</Link>} />
```

Deltas from stock shadcn:

- `button`: sizes 28/24/32 px, a smaller padding on the icon side, a Notion `ghost`, `secondary` hover
  `accent-strong`, no shadows. `outline` lays its hover tint over its opaque background. A `floating` variant is for a
  button over a map, an image or any non-page surface: opaque in every state, `shadow-menu`, no border, the `accent`
  tint on hover and `accent-strong` while `aria-expanded="true"`.
- `badge`: a `tag` variant and a `color` prop with the nine palette colours (and `default`); `color` applies to every
  variant but `destructive`, which keeps its own fill and white text. `alert`: palette colour variants (a
  Notion callout).
- `input`, `textarea`, `select`, `input-group`: 28 px high, grey `field` background, thin `input` border.
- `dropdown-menu`, `select`, `popover`, `command`: radius 10, `shadow-menu` without a border, 28 px items.
- `command`: `CommandDialog` passes its `title` to cmdk's `label`, the search field's accessible name (cmdk's
  `aria-labelledby` wins over an `aria-label` on `CommandInput`). `CommandInput` renders its `children` at the end of
  the input row and merges `wrapperClassName` into the row:

  ```tsx
  <CommandDialog open={open} onOpenChange={setOpen} title="Search pages">
    <CommandInput placeholder="Search…" wrapperClassName="h-12">
      <Kbd>Esc</Kbd>
    </CommandInput>
    <CommandList>…</CommandList>
  </CommandDialog>
  ```

- **Back closes the window first (#2032).** An open `Dialog`, `Sheet` or `AlertDialog` owns one history entry at the
  current URL (`{ ...history.state, __sftBackLayer: <token> }`, so a router's own keys such as Next.js's `__NA` stay on
  it). The back gesture or button (an installed PWA on iOS, Android's back button, the browser's Back) closes the top
  window and leaves the page where it is; the next back leaves the page. Nested windows close one at a time, the top
  one first, also when they open in one render. A window closed another way (its close button, Escape, a tap outside,
  `open` set to false, the window unmounting) goes back over its entry, so no extra back step is left; after a route
  change its entry is no longer the current one and nothing is undone. Controlled (`open`) and uncontrolled
  (`defaultOpen`, a trigger) roots both work. A link inside a window (a menu sheet's section links) needs nothing: a
  window closed within a second of a click on a same-origin link keeps its entry, so the router's later push is not
  undone, and the back gesture steps over any entry whose window is no longer open (also one left before a reload), so it
  never costs an extra back (#2035). Going forward onto such an entry steps back over it as well. `closeOnBack={false}` turns it off for one window, for an app that keeps
  its own history entry for it (a side panel whose URL carries the open item). A choice that closes a window and
  navigates (a menu row that opens another page, a saved form that opens the saved item) passes the navigation to
  `useAfterWindowClose()`: `afterWindowClose(() => router.push(href))` next to `setOpen(false)` runs it once the window
  has gone back over its entry, so the new page lands on top of the page's entry and one back returns to it. Called
  without a window closing, it runs right after the render. `useCloseOnBack(isOpen, onClose)` gives the same behaviour
  to a window the app builds itself.
- `dialog`, `alert-dialog`: radius 10, `shadow-dialog`, no border. `DialogContent size="wide"` is half the
  viewport wide from `lg` (`lg:max-w-1/2`) and `max-w-lg` between `sm` and `lg`, for a form with a list above its
  fields; the default stays `max-w-lg`. `size="lg"` is the standard popup for a form or a list: centred with a
  quarter of the viewport free on every side from `lg` (`lg:max-w-1/2 lg:h-1/2`, at least `min-h-96`), three
  quarters of it from `sm`, the 1 rem gutter on a phone; its height is fixed and its content scrolls in a column
  (an app with a fixed header and footer sets `p-0 gap-0` and scrolls its own body with
  `min-h-0 flex-1 overflow-y-auto`). `size="sm"` is a small popup for little data: `max-w-md`, its height by
  content up to the viewport's gutter, then scrolling. `size="form"` is a create or edit form: `max-w-2xl` (672 px)
  from `md`, `max-w-lg` from `sm`, the 1 rem gutter on a phone, its height by content up to the viewport's gutter,
  then scrolling inside. `DialogFooter sticky` keeps the footer at the bottom edge of a scrolling dialog (any size
  that scrolls) while the fields scroll under it: a top border on the dialog's surface, bleeding over the content's
  `p-6` (`sticky -bottom-6 -mx-6 -mb-6`, so an app that changes the content's padding sets its own offsets),
  `data-sticky="true"`; on a phone its buttons stay full width with the primary on top.

  ```tsx
  <DialogContent size="form">
    <DialogHeader>…</DialogHeader>
    <FieldGroup>…</FieldGroup>
    <DialogFooter sticky showCloseButton closeLabel="Cancel">
      <Button type="submit">Create</Button>
    </DialogFooter>
  </DialogContent>
  ```

  `DialogHeader sticky` is its mirror for a long details dialog: the header (title, description) stays at the top
  edge with a bottom border while the body scrolls (`sticky -top-6 -mx-6 -mt-6 z-10`, `data-sticky="true"`, `pr-12`
  so the title clears the close button). The content's close button stays above it at the same corner, in every size
  (the `lg` column included) and both `closeButtonSize`s; it follows the header as a later sibling (Tailwind
  `peer/dialog-header`), so the sticky header must be a direct child of `DialogContent`. A details header puts a line
  of facts (an ID, a tag, the owning record) above the title:

  ```tsx
  <DialogContent size="form">
    <DialogHeader sticky>
      <p className="text-xs text-muted-foreground">OQ-12 · release · payments</p>
      <DialogTitle>Release the payments package</DialogTitle>
      <DialogDescription>Waiting for the owner since the last merge.</DialogDescription>
    </DialogHeader>
    …
    <DialogFooter sticky>…</DialogFooter>
  </DialogContent>
  ```

  `size="full"` covers the whole window on a phone and on a desktop, for a long edit form opened as one popup: `top-0
  left-0`, full width, `h-dvh`, no translate, no rounded corners, its content stacked at the top of a column that
  scrolls inside (as `lg`), and a footer pushed to the window's bottom when the content is short
  (`[&>[data-slot=dialog-footer]]:mt-auto`). On a phone with `viewport-fit=cover` it keeps clear of the notch and the
  home indicator with transparent borders as wide as the `env(safe-area-inset-*)` insets, so the content's `p-6`, the
  sticky header and footer and the close button keep their usual offsets inside the safe area.

  ```tsx
  <DialogContent size="full">
    <DialogHeader sticky>…</DialogHeader>
    <FieldGroup>…</FieldGroup>
    <DialogFooter sticky showCloseButton closeLabel="Cancel">
      <Button type="submit">Save</Button>
    </DialogFooter>
  </DialogContent>
  ```

  `size="inset"` is `full` on a phone and a tablet and, from `lg`, a popup with a fifth of the window free on every
  side (`lg:inset-[20%]`, 60% of the window's width and height, `lg:rounded-xl`), for a long edit form that covers a
  phone's screen but stays a popup on a desktop. It keeps `full`'s column that scrolls inside, the safe-area borders
  and the footer at the bottom, so the sticky header and footer work the same at every width.

  ```tsx
  <DialogContent size="inset">
    <DialogHeader sticky>…</DialogHeader>
    <FieldGroup>…</FieldGroup>
    <DialogFooter sticky showCloseButton closeLabel="Cancel">
      <Button type="submit">Save</Button>
    </DialogFooter>
  </DialogContent>
  ```

  `AlertDialogBody` holds a long confirmation (every item a bulk action sends, a result per item with a Retry): with
  a body inside, `AlertDialogContent` caps its height at the viewport's gutter (`max-h-[calc(100dvh-2rem)]`) and
  becomes a column where the header and the footer keep their height (`shrink-0`) and the body takes the rest and
  scrolls (`min-h-0 flex-1 overflow-y-auto`, bleeding to the content's edges with `-mx-6 px-6`), so the title and the
  buttons stay in view in both sizes. An alert without a body keeps its height by content.

  ```tsx
  <AlertDialogContent>
    <AlertDialogHeader>…</AlertDialogHeader>
    <AlertDialogBody>
      <ul>…</ul>
    </AlertDialogBody>
    <AlertDialogFooter>…</AlertDialogFooter>
  </AlertDialogContent>
  ```

  `DialogFooter showCloseButton` puts its close button
  before `children`, so a form dialog's footer reads cancel then confirm (confirm on top on a phone); the button is
  `type="button"`, so inside a `<form>` it closes the dialog without submitting. `card`: `shadow-card` instead of a
  border.
- `checkbox` 16 px with a 1.5 px border; `checked="indeterminate"` (`aria-checked="mixed"`, a "some selected" group
  box) is filled like `checked` and shows a minus sign instead of the tick. `radio-group` drawn the same (round, a
  `primary` dot), `switch` 26 × 16 (thumb shadow in `SWITCH_THUMB_SHADOW_CLASS`, for a native switch drawn the same),
  `tooltip` dark without an arrow, `tabs` default to the `line` variant, `progress` 6 px.
- `tabs`: `TabsList scrollable` is a tab strip wider than a phone screen. It keeps to its container's width
  (`w-full min-w-0`, and the `Tabs` root gets `min-w-0`, so a grid or flex parent does not widen to the tabs), scrolls
  sideways by touch, wheel and the arrow keys (focus moves to the next tab), keeps every trigger at its own width and
  scrolls the active tab into the middle whenever it changes; it combines with `size="touch"`. Sets
  `data-scrollable="true"` on the list. `tabsListVariants` (the list's class builder) lives in a plain module, so a
  Server Component can call it to style its own list.

  ```tsx
  <Tabs value={tab} onValueChange={setTab}>
    <TabsList scrollable size="touch">…</TabsList>
  </Tabs>
  ```
- `table`: a 34 px header in `muted-foreground`, a line under the last row too.
- `sidebar`: a controlled sidebar keeps no cookie; the phone sheet's title and description are props; the menu
  skeleton's width is stable per item (shadcn draws a random one during render).
- `item`: inside an `ItemGroup` (a `role="list"`) every `Item` renders `role="listitem"`; an `asChild` item keeps its
  child's role (a link stays a link), so wrap it in an element with `role="listitem"`. `scroll-area`: the viewport
  takes `tabIndex={0}` so keyboard users can scroll it; `viewportProps` reach the viewport (`tabIndex: -1` removes
  the tab stop when the content has its own focusable elements). `scrollbars` (`"vertical"` by default,
  `"horizontal"` or `"both"`) chooses the bars it draws.
- `sonner`: no `next-themes`; `theme` is a prop. Focus everywhere: `ring-2 ring-ring` instead of `ring-[3px]`.

A component the app needs beyond these: add it in this package (`npx shadcn@latest add <name>` in a scratch app,
then the deltas above), not in the app.

## Tokens

`NOTION_THEME` (`src/tokens.ts`, also exported as `theme`, the name every theme package uses) is the source, declared
with the kit's `defineTheme`; `tests/tokens.test.ts` keeps it equal to the design system's token snapshot
(`tests/fixtures/notion-tokens.json`). When the design system changes, refresh the snapshot and the definition in one
change. `cn` is `createThemeCn(NOTION_THEME)`. The build writes `theme.css` with the kit's `softure-theme-css` from
`softureTheme` in `package.json` (the kit README, "The theme package contract").

**Contrast.** Every text colour meets WCAG 2.2 AA (4.5:1) on the surfaces the parts put it on, in light and dark,
and the focus ring reaches 3:1 against the page; `tests/contrast.test.ts` lists the pairs and guards them. The values
are the design system's, shifted in lightness only (hue and chroma kept) where a pair fell short. Blue text is
`text-link`, not `text-primary`: `primary` is the fill under white text, and in dark no one blue serves both, so
`link` is a lighter blue there (in light both are `#0171cf`). The destructive fill is dimmed in dark
(`dark:bg-destructive/60`, as shadcn/ui's badge), so `destructive` in dark is the lighter text red. Inline code has its
own `code-foreground`, since the palette `red` falls short on the grey code chip.
Control boundaries and states reach 3:1 (SC 1.4.11): the `input` border of fields and select triggers, the
`control-off` switch track, the checked fill, the progress fill against its track (in dark the default fill is
`link`), and the selected pill of the default `Tabs` variant, which keeps its fill and shadow and draws an `input`
border outside its fill (`bg-clip-padding`), so the border reads against the list as well as the pill. Use `border-input` for a field's boundary only; a separator or a button outline uses `border-border`, which
is decoration and stays quiet.

**Component classes.** `Badge`, `Status`, `Button` and `SortableItem` sit on every row of a list screen, so they render
a few short classes instead of their whole utility lists (`notion-badge notion-badge-ghost notion-status text-green`,
`notion-btn notion-btn-default notion-btn-size-default`, `group/sortable-item notion-sortable-item`).
`badgeVariants()` and `buttonVariants()` return the same classes. Their utilities live in `src/component-classes.ts`
and reach the app once, as the theme's `componentClasses` in `theme.css` (the kit README, "Component classes"), which
the app's Tailwind compiles like the rest of the theme: nothing to import or add as a source. A utility passed in
`className` still wins over the component's own (`<Button className="w-full">`), as when tailwind-merge merged them,
and the component's `hover:` and `dark:` rules still win over a plain utility there. The names start with `notion-`,
not `sft-`, because `@softure-ai/ui` renders `sft-button…` for its own buttons. A test that reads a component's look
by its classes expands them first (`tests/component-classes.ts`); `tests/component-classes.test.tsx` keeps each
`class` at 60 characters or less in the default variant.

**Overriding a token.** Redefine its CSS variable after `theme.css` (`:root { --primary: #e16259; }`, and the same in
a `.dark` block for the dark value), or build a variant with `extendTheme(theme, { name, colors: { … } })` and write
it with `buildThemeCss` (the kit README, "Overriding in an app").

## Testing

The suite keeps the package equal to the design system: a class that drifts fails a gate before merge. Layers 1–5
and 8 run in `npm test`; the visual and accessibility layers and the coverage threshold run in the `themes` workflow
on every pull request that touches `themes/`.

1. **Every export renders** (`tests/render.test.tsx`): one gallery case (`tests/gallery/cases.tsx`) per component,
   composition and `cva` variant × size, overlays open.
2. **Class parity** (`tests/parity.test.tsx`): every case's `data-slot` elements with their class strings equal
   `tests/fixtures/notion-slots.json`.
3. **Upstream guard** (`tests/upstream.test.ts`): each `src/ui` file equals the pinned shadcn new-york v4 source
   (`tests/upstream/*.tsx.txt`, commit in `tests/upstream/source.json`) with the deltas listed in
   `tests/upstream/deltas.ts`, each with its reason. A change nobody listed fails here.
4. **Behaviour** (`tests/behaviour/`): the sidebar's modes, phone sheet, cookie and labels; form controls; overlays
   (open, choose, close label, Escape, focus return); tabs; every message-layer prop.
5. **Tailwind generation** (`tests/tailwind-classes.test.ts`): every class written in `src/ui` and `src/notion` and
   every class in the parity fixture generates CSS on the theme (no unknown token, no cleared default colour).
6. **Visual regression** (`visual/gallery.spec.ts`): the gallery and each overlay at 1440 and 390 px, light and dark,
   against `visual/baselines/`, in Playwright's Chromium with fonts from npm packages.
   `visual/bridge.spec.ts` does the same for `@softure-ai/ui` components wired as the README says (ui's styles, the
   scoped preflight, the theme, the bridge): the same screen in the app shell, in a `PageFrame` and in a `.dark` band,
   each of ui's colour tokens checked against the Notion colour it paints, a baseline and axe.
7. **Accessibility**: axe (WCAG 2.1 A and AA, colour contrast included) on the same pages; the token pairs in
   `tests/contrast.test.ts` (see Contrast above) run in `npm test`.
8. **Inventory** (`tests/inventory.test.ts`): exports, files, the README's component list and the gallery agree.

Coverage of `src` stays at or above 90% of statements and branches (`npm run test:coverage -w @softure-ai/theme-notion`).

**Changing a component on purpose.** Edit the file, then in the same change:

- add or edit its entry in `tests/upstream/deltas.ts` (the upstream text, the package's text, why);
- refresh the parity fixture and review its diff:
  `UPDATE_FIXTURES=1 npx vitest run themes/theme-notion/tests/parity.test.tsx`;
- refresh the visual baselines and look at the changed images:
  `npm run test:visual -w @softure-ai/theme-notion -- --update-snapshots` (needs
  `npx playwright install chromium` once). The CI job uploads the expected, actual and diff images when a comparison
  fails.

A new component gets a case in `tests/gallery/cases.tsx` (and its `cva` axes in `CVA_AXES`), a pinned upstream file
when it comes from shadcn, and a line in the component list above.
