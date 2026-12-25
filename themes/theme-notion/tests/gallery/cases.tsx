import { BedDouble, Bell, Calendar, CircleCheck, CircleDashed, FileText, Folder, House, Inbox, LogOut, Plane, Plus, Rocket, RotateCw, Search, Settings, Trash2, TrainFront, TriangleAlert, X } from "lucide-react";
import type { ReactElement } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
  AlertTitle,
  AsidePanel,
  AsidePanelProvider,
  AsidePanelSidebarOpener,
  AsidePanelToggle,
  type AsidePanelState,
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
  Badge,
  Board,
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  ButtonGroup,
  ButtonGroupSeparator,
  ButtonGroupText,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
  DetailTable,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
  FilterChip,
  FilterChipAdd,
  FoldRow,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
  Kbd,
  KbdGroup,
  Label,
  MarkPopover,
  MiniProgress,
  PageFrame,
  PageHeader,
  PageLayout,
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
  Progress,
  RadioGroup,
  RadioGroupItem,
  PropertyList,
  ScrollArea,
  ScrollBar,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  Separator,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetMenu,
  SheetMenuButton,
  SheetMenuItem,
  SheetTitle,
  SheetTrigger,
  ResizeHandle,
  SidePanel,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarCollapseToggle,
  SidebarSeparator,
  SidebarTrigger,
  Skeleton,
  Spinner,
  StatCards,
  SortableActivator,
  SortableHandle,
  SortableItem,
  SortableList,
  List,
  ListGroup,
  ListGroupHeading,
  ListEntry,
  ListItem,
  ListRow,
  Steps,
  StatPills,
  StatsFold,
  ResultBadge,
  RowActionsMenu,
  Status,
  Switch,
  TabBar,
  Timeline,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Toaster,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  UpdatePrompt,
  PullToRefresh,
  InstallBar,
  LaunchScreen,
  RouteLoading,
  TopLoadingBar,
  UploadField,
  UploadItem,
  UploadList,
  UploadSummary,
  VideoPlayer,
  VoiceRecorder,
  DocumentList,
  DocumentRow,
  DocumentViewer,
  type PdfEngine,
  FileInput,
  FormGrid,
  Code,
  CodeBlock,
  CopyButton,
  DatePicker,
  DateTimePicker,
  ExternalLinkHint,
  ExternalLinkProvider,
  ExternalTextLink,
  GitHubIcon,
  HelpTooltip,
  StarRating,
  Prose,
  TableSortHead,
  TableViewSettings,
  type TableViewColumn,
} from "../../src/index.js";

// The columns of the gallery's invoice table, as an app's view settings list them.
const GALLERY_TABLE_COLUMNS: readonly TableViewColumn[] = [
  { id: "number", label: "Number", isVisible: true, canHide: false },
  { id: "amount", label: "Amount", isVisible: true },
  { id: "client", label: "Client", isVisible: false },
  { id: "due", label: "Due date", isVisible: false },
];

// The install bar's copy, as `pwaMessages.en.install` in `@softure-ai/pwa` has it.
const INSTALL_COPY = {
  title: "Install the app",
  description: "Open it from your home screen, full screen, even offline.",
  install: "Install",
  shareStep: "Tap Share in the browser's toolbar",
  addStep: "Choose Add to Home Screen",
  close: "Close",
};

// The pull to refresh's copy, as `pwaMessages.en.pullToRefresh` in @softure-ai/pwa has it.
const PULL_COPY = { pull: "Pull down to refresh", release: "Release to refresh", refreshing: "Refreshing" };

// The document viewer's engine in the gallery: two blank A4 pages, drawn at once, so the page needs no PDF and no
// pdf.js chunk and its picture never waits on a render.
const GALLERY_PDF_ENGINE: PdfEngine = {
  open: () =>
    Promise.resolve({
      pageCount: 2,
      renderPage: (_pageNumber: number, canvas: HTMLCanvasElement, width: number) => {
        canvas.width = width;
        canvas.height = Math.round(width * 1.414);
        canvas.style.width = `${String(width)}px`;
        canvas.style.height = `${String(Math.round(width * 1.414))}px`;
        return Promise.resolve();
      },
      destroy: () => undefined,
    }),
};
const GALLERY_PDF = { blob: new Blob(["%PDF-1.7"], { type: "application/pdf" }) };

// The launch screen's icon: a rounded mark, inline so the gallery needs no icon route.
const LAUNCH_ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2383e2"/><path d="M20 32h24M32 20v24" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>')}`;

/** One rendering of the gallery: a component, a variant or a composition, as an app would use it. */
export interface GalleryCase {
  /** Unique, stable: the key of the parity fixture and of the visual page. */
  readonly name: string;
  /** The component (or composition) the case shows, as exported from the package root. */
  readonly component: string;
  /** The cva options the case selects, by prop name, for the variant coverage check. */
  readonly options?: Readonly<Record<string, string>>;
  /** A CSS selector the rendered case must contain: its root. */
  readonly root: string;
  /**
   * Drawn on a page of its own in the visual gallery: an open overlay (portalled to body, fixed) or a fixed sidebar,
   * which would cover the other cases.
   */
  readonly isIsolated?: boolean;
  /** On the visual page, the element to click first: a part that only opens on a click (no open prop). */
  readonly clickToOpen?: string;
  readonly render: () => ReactElement;
}

/** The cva variant axes of the ui files, by the component that takes them; tests compare it with the sources. */
export const CVA_AXES: Readonly<Record<string, { readonly component: string; readonly axes: Readonly<Record<string, readonly string[]>> }>> = {
  alertVariants: {
    component: "Alert",
    axes: { variant: ["default", "destructive", "gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] },
  },
  badgeVariants: {
    component: "Badge",
    axes: {
      variant: ["default", "secondary", "destructive", "outline", "ghost", "link", "tag"],
      color: ["none", "default", "gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"],
    },
  },
  buttonGroupVariants: { component: "ButtonGroup", axes: { orientation: ["horizontal", "vertical"] } },
  buttonVariants: {
    component: "Button",
    axes: {
      variant: ["default", "destructive", "outline", "secondary", "ghost", "link", "floating"],
      size: ["default", "xs", "sm", "lg", "icon", "icon-xs", "icon-sm", "icon-lg", "touch", "icon-touch", "touch-compact", "icon-touch-compact"],
    },
  },
  emptyMediaVariants: { component: "EmptyMedia", axes: { variant: ["default", "icon"] } },
  fieldVariants: { component: "Field", axes: { orientation: ["vertical", "horizontal", "responsive"] } },
  inputGroupAddonVariants: { component: "InputGroupAddon", axes: { align: ["inline-start", "inline-end", "block-start", "block-end"] } },
  inputGroupButtonVariants: { component: "InputGroupButton", axes: { size: ["xs", "sm", "icon-xs", "icon-sm"] } },
  itemVariants: { component: "Item", axes: { variant: ["default", "outline", "muted"], size: ["default", "sm"] } },
  itemMediaVariants: { component: "ItemMedia", axes: { variant: ["default", "icon", "image"] } },
  sidebarMenuButtonVariants: { component: "SidebarMenuButton", axes: { variant: ["default", "outline"], size: ["default", "sm", "lg"] } },
  tabsListVariants: { component: "TabsList", axes: { variant: ["default", "line"], size: ["default", "touch"], scrollable: ["false", "true"] } },
};

type Options = Readonly<Record<string, string>>;

/** Every combination of the axes of one cva, as option records. */
function combine(axes: Readonly<Record<string, readonly string[]>>): Options[] {
  return Object.entries(axes).reduce<Options[]>(
    (combinations, [prop, values]) => combinations.flatMap((combination) => values.map((value) => ({ ...combination, [prop]: value }))),
    [{}],
  );
}

function describeOptions(options: Options): string {
  return Object.entries(options)
    .map(([prop, value]) => `${prop}=${value}`)
    .join(",");
}

/** One case per combination of a cva's axes. */
function matrix(cva: keyof typeof CVA_AXES, root: string, draw: (options: Options) => ReactElement): GalleryCase[] {
  const { component, axes } = CVA_AXES[cva] ?? { component: "", axes: {} };
  return combine(axes).map((options) => ({
    name: `${component}[${describeOptions(options)}]`,
    component,
    options,
    root,
    render: () => draw(options),
  }));
}

/** One case per value of one axis. */
function axis(cva: keyof typeof CVA_AXES, prop: string, root: string, draw: (value: string) => ReactElement): GalleryCase[] {
  const { component, axes } = CVA_AXES[cva] ?? { component: "", axes: {} };
  return (axes[prop] ?? []).map((value) => ({
    name: `${component}[${prop}=${value}]`,
    component,
    options: { [prop]: value },
    root,
    render: () => draw(value),
  }));
}

const PALETTE = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;

// A 1 × 1 transparent PNG: an avatar image that loads offline.
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

function AsidePanelDemo({ initialState }: { initialState: AsidePanelState }) {
  return (
    <AsidePanelProvider initialState={initialState}>
      <Sidebar collapsible="offcanvas">
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton isActive>
                    <Plane />
                    <span>Trips</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <SidebarInset className="gap-2 p-4 pt-12">
        <AsidePanelSidebarOpener />
        <AsidePanelToggle />
        <h1 className="text-heading-2">Lisbon</h1>
        <p className="text-ui text-muted-foreground">Three nights, two stops.</p>
      </SidebarInset>
      <AsidePanel title="Map">
        <div className="grid gap-2 p-4">
          <p className="text-ui">Alfama</p>
          <p className="text-ui">Belém</p>
        </div>
      </AsidePanel>
    </AsidePanelProvider>
  );
}

function SidebarDemo({ collapsible, side, variant }: { collapsible?: "offcanvas" | "icon" | "none"; side?: "left" | "right"; variant?: "sidebar" | "floating" | "inset" }) {
  return (
    <SidebarProvider defaultOpen>
      <Sidebar collapsible={collapsible} side={side} variant={variant}>
        <SidebarHeader>
          {collapsible === "icon" ? <SidebarCollapseToggle /> : null}
          <SidebarInput placeholder="Search" aria-label="Search" />
        </SidebarHeader>
        <SidebarSeparator />
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupAction title="Add page">
              <Plus />
            </SidebarGroupAction>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton isActive>
                    <Inbox />
                    <span>Inbox</span>
                  </SidebarMenuButton>
                  <SidebarMenuBadge>12</SidebarMenuBadge>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton tooltip="Projects">
                    <Folder />
                    <span>Projects</span>
                  </SidebarMenuButton>
                  <SidebarMenuAction showOnHover aria-label="Add a project page">
                    <Plus />
                  </SidebarMenuAction>
                  <SidebarMenuSub>
                    <SidebarMenuSubItem>
                      <SidebarMenuSubButton href="#roadmap" isActive>
                        <span>Roadmap</span>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                    <SidebarMenuSubItem>
                      <SidebarMenuSubButton href="#notes" size="sm">
                        <span>Notes</span>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  </SidebarMenuSub>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton>
                <Settings />
                <span>Settings</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset>
        <header className="flex h-12 items-center gap-2 px-4">
          <SidebarTrigger />
          <span className="text-ui-medium">Inbox</span>
        </header>
      </SidebarInset>
    </SidebarProvider>
  );
}

const UI_CASES: readonly GalleryCase[] = [
  {
    name: "Accordion",
    component: "Accordion",
    root: '[data-slot="accordion"]',
    render: () => (
      <Accordion type="single" defaultValue="one" collapsible className="w-80">
        <AccordionItem value="one">
          <AccordionTrigger>What is a workspace?</AccordionTrigger>
          <AccordionContent>A shared space for pages and databases.</AccordionContent>
        </AccordionItem>
        <AccordionItem value="two">
          <AccordionTrigger>Who can see it?</AccordionTrigger>
          <AccordionContent>Its members.</AccordionContent>
        </AccordionItem>
      </Accordion>
    ),
  },
  {
    name: "AccordionTrigger[size=touch]",
    component: "AccordionTrigger",
    root: '[data-slot="accordion"]',
    render: () => (
      <Accordion type="single" collapsible className="w-80">
        <AccordionItem value="one">
          <AccordionTrigger size="touch" className="py-2">What is a workspace?</AccordionTrigger>
          <AccordionContent>A shared space for pages and databases.</AccordionContent>
        </AccordionItem>
      </Accordion>
    ),
  },
  ...axis("alertVariants", "variant", '[data-slot="alert"]', (variant) => (
    <Alert variant={variant as "default"} className="w-96">
      <TriangleAlert />
      <AlertTitle>Payment overdue</AlertTitle>
      <AlertDescription>The invoice was due on Monday.</AlertDescription>
    </Alert>
  )),
  {
    name: "AlertDialog",
    component: "AlertDialog",
    root: '[data-slot="alert-dialog-content"]',
    isIsolated: true,
    render: () => (
      <AlertDialog defaultOpen>
        <AlertDialogTrigger asChild>
          <Button variant="outline">Delete</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <TriangleAlert />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete the page?</AlertDialogTitle>
            <AlertDialogDescription>It moves to the trash for 30 days.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    ),
  },
  {
    name: "AlertDialog[size=sm]",
    component: "AlertDialog",
    root: '[data-slot="alert-dialog-content"][data-size="sm"]',
    isIsolated: true,
    render: () => (
      <AlertDialog defaultOpen>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Leave the page?</AlertDialogTitle>
            <AlertDialogDescription>Unsaved changes are lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm">Stay</AlertDialogCancel>
            <AlertDialogAction size="sm" variant="destructive">
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    ),
  },
  {
    name: "AlertDialog[body]",
    component: "AlertDialog",
    root: '[data-slot="alert-dialog-content"]',
    isIsolated: true,
    render: () => (
      <AlertDialog defaultOpen>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send 30 items to work?</AlertDialogTitle>
            <AlertDialogDescription>Each item goes to its project's queue.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogBody>
            <ul className="flex flex-col gap-2">
              {Array.from({ length: 30 }, (_, index) => (
                <li key={index} className="flex items-center justify-between gap-2 text-sm">
                  <span>Item {index + 1} · Project {(index % 3) + 1}</span>
                  {index % 5 === 4 ? (
                    <Button variant="outline" size="sm">
                      Retry item {index + 1}
                    </Button>
                  ) : (
                    <span className="text-muted-foreground">Sent</span>
                  )}
                </li>
              ))}
            </ul>
          </AlertDialogBody>
          <AlertDialogFooter>
            <AlertDialogCancel>Close</AlertDialogCancel>
            <AlertDialogAction>Send again</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    ),
  },
  ...(["sm", "default", "lg"] as const).map(
    (size): GalleryCase => ({
      name: `Avatar[size=${size}]`,
      component: "Avatar",
      root: `[data-slot="avatar"][data-size="${size}"]`,
      render: () => (
        <AvatarGroup>
          <Avatar size={size}>
            <AvatarImage src={PIXEL} alt="" />
            <AvatarFallback>JA</AvatarFallback>
            <AvatarBadge />
          </Avatar>
          <Avatar size={size}>
            <AvatarFallback>KM</AvatarFallback>
          </Avatar>
          <AvatarGroupCount>+3</AvatarGroupCount>
        </AvatarGroup>
      ),
    }),
  ),
  ...matrix("badgeVariants", '[data-slot="badge"]', ({ variant, color }) => (
    <Badge variant={variant as "default"} color={color as "none"}>
      <CircleCheck />
      Marketing
    </Badge>
  )),
  {
    name: "Badge[wrap]",
    component: "Badge",
    root: "[data-gallery-badge-wrap]",
    render: () => (
      <div data-gallery-badge-wrap="" className="flex w-30 flex-col items-start gap-2">
        <Badge variant="tag" color="orange" wrap>
          Waits for deploy to production
        </Badge>
        <Badge variant="secondary" wrap>
          <CircleCheck />
          implement 1/2, impl-review next
        </Badge>
      </div>
    ),
  },
  {
    name: "Breadcrumb",
    component: "Breadcrumb",
    root: '[data-slot="breadcrumb"]',
    render: () => (
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="#workspace">Workspace</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbEllipsis />
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Roadmap</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    ),
  },
  ...matrix("buttonVariants", '[data-slot="button"]', ({ variant, size }) => (
    <Button variant={variant as "default"} size={size as "default"} aria-label={size?.startsWith("icon") === true ? "Add" : undefined}>
      <Plus />
      {size?.startsWith("icon") === true ? null : "New page"}
    </Button>
  )),
  ...axis("buttonGroupVariants", "orientation", '[data-slot="button-group"]', (orientation) => (
    <ButtonGroup orientation={orientation as "horizontal"}>
      <ButtonGroupText>View</ButtonGroupText>
      <Button variant="outline">Table</Button>
      <ButtonGroupSeparator />
      <Button variant="outline">Board</Button>
    </ButtonGroup>
  )),
  {
    name: "Card",
    component: "Card",
    root: '[data-slot="card"]',
    render: () => (
      <Card className="w-96">
        <CardHeader>
          <CardTitle>Monthly report</CardTitle>
          <CardDescription>October, all projects</CardDescription>
          <CardAction>
            <Button variant="ghost" size="icon-sm" aria-label="Settings">
              <Settings />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>Twelve pages changed this month.</CardContent>
        <CardFooter>
          <Button size="sm">Open</Button>
        </CardFooter>
      </Card>
    ),
  },
  {
    name: "Checkbox",
    component: "Checkbox",
    root: '[data-slot="checkbox"]',
    render: () => (
      <div className="flex items-center gap-3">
        <Checkbox aria-label="Unchecked" />
        <Checkbox aria-label="Checked" defaultChecked />
        <Checkbox aria-label="Some selected" defaultChecked="indeterminate" />
        <Checkbox aria-label="Invalid" aria-invalid />
        <Checkbox aria-label="Disabled" disabled defaultChecked />
      </div>
    ),
  },
  {
    name: "Collapsible",
    component: "Collapsible",
    root: '[data-slot="collapsible"]',
    render: () => (
      <Collapsible defaultOpen className="w-80">
        <CollapsibleTrigger asChild>
          <Button variant="ghost">Details</Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="text-ui">Created on 3 October.</CollapsibleContent>
      </Collapsible>
    ),
  },
  {
    name: "Command",
    component: "Command",
    root: '[data-slot="command"]',
    render: () => (
      <Command className="w-80">
        <CommandInput placeholder="Search pages" />
        <CommandList>
          <CommandEmpty>No pages.</CommandEmpty>
          <CommandGroup heading="Pages">
            <CommandItem>
              <FileText />
              Roadmap
              <CommandShortcut>⌘R</CommandShortcut>
            </CommandItem>
            <CommandItem>
              <Calendar />
              Calendar
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Settings">
            <CommandItem>
              <Settings />
              Preferences
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    ),
  },
  {
    name: "CommandDialog",
    component: "CommandDialog",
    root: '[data-slot="dialog-content"] [data-slot="command"]',
    isIsolated: true,
    render: () => (
      <CommandDialog open>
        <CommandInput placeholder="Search" />
        <CommandList>
          <CommandGroup heading="Pages">
            <CommandItem>Roadmap</CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    ),
  },
  {
    name: "Dialog",
    component: "Dialog",
    root: '[data-slot="dialog-content"]',
    isIsolated: true,
    render: () => (
      <Dialog defaultOpen>
        <DialogTrigger asChild>
          <Button>Share</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share the page</DialogTitle>
            <DialogDescription>Anyone with the link can view it.</DialogDescription>
          </DialogHeader>
          <Input aria-label="Link" defaultValue="https://example.com/roadmap" readOnly />
          <DialogFooter showCloseButton>
            <Button>Copy link</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "Dialog[closeButtonSize=touch]",
    component: "Dialog",
    root: '[data-slot="dialog-content"]',
    isIsolated: true,
    render: () => (
      <Dialog defaultOpen>
        <DialogContent closeButtonSize="touch">
          <DialogHeader>
            <DialogTitle>Share the page</DialogTitle>
            <DialogDescription>Anyone with the link can view it.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "Dialog[size=wide]",
    component: "Dialog",
    root: '[data-slot="dialog-content"]',
    isIsolated: true,
    render: () => (
      <Dialog defaultOpen>
        <DialogContent size="wide">
          <DialogHeader>
            <DialogTitle>Add a note</DialogTitle>
            <DialogDescription>The note goes under the list.</DialogDescription>
          </DialogHeader>
          <Textarea aria-label="Note" defaultValue="Call the supplier on Monday." />
          <DialogFooter showCloseButton closeLabel="Cancel">
            <Button>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "Dialog[size=form]",
    component: "Dialog",
    root: '[data-slot="dialog-content"]',
    isIsolated: true,
    render: () => (
      <Dialog defaultOpen>
        <DialogContent size="form">
          <DialogHeader>
            <DialogTitle>New client</DialogTitle>
            <DialogDescription>The client appears in the list once saved.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {["Name", "Company", "Email", "Phone", "Street", "City", "Postcode", "Country", "Tax ID"].map((label) => (
              <Field key={label}>
                <FieldLabel htmlFor={`client-${label}`}>{label}</FieldLabel>
                <Input id={`client-${label}`} />
              </Field>
            ))}
          </FieldGroup>
          <DialogFooter sticky showCloseButton closeLabel="Cancel">
            <Button>Create client</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "Dialog[size=full]",
    component: "Dialog",
    root: '[data-slot="dialog-content"]',
    isIsolated: true,
    render: () => (
      <Dialog defaultOpen>
        <DialogContent size="full">
          <DialogHeader sticky>
            <DialogTitle>Edit the order</DialogTitle>
            <DialogDescription>The changes apply once saved.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {["Customer", "Company", "Email", "Phone", "Street", "City", "Postcode", "Country", "Tax ID", "Order number", "Delivery date", "Carrier", "Tracking number", "Discount", "Note"].map((label) => (
              <Field key={label}>
                <FieldLabel htmlFor={`order-${label}`}>{label}</FieldLabel>
                <Input id={`order-${label}`} />
              </Field>
            ))}
          </FieldGroup>
          <DialogFooter sticky showCloseButton closeLabel="Cancel">
            <Button>Save the order</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "Dialog[size=inset]",
    component: "Dialog",
    root: '[data-slot="dialog-content"]',
    isIsolated: true,
    render: () => (
      <Dialog defaultOpen>
        <DialogContent size="inset">
          <DialogHeader sticky>
            <DialogTitle>Edit the order</DialogTitle>
            <DialogDescription>The changes apply once saved.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {["Customer", "Company", "Email", "Phone", "Street", "City", "Postcode", "Country", "Tax ID", "Order number", "Delivery date", "Carrier", "Tracking number", "Discount", "Note"].map((label) => (
              <Field key={label}>
                <FieldLabel htmlFor={`inset-order-${label}`}>{label}</FieldLabel>
                <Input id={`inset-order-${label}`} />
              </Field>
            ))}
          </FieldGroup>
          <DialogFooter sticky showCloseButton closeLabel="Cancel">
            <Button>Save the order</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "Dialog[header=sticky]",
    component: "Dialog",
    root: '[data-slot="dialog-content"]',
    isIsolated: true,
    render: () => (
      <Dialog defaultOpen>
        <DialogContent size="form">
          <DialogHeader sticky>
            <p className="text-xs text-muted-foreground">OQ-12 · release · payments</p>
            <DialogTitle>Release the payments package</DialogTitle>
            <DialogDescription>Waiting for the owner since the last merge.</DialogDescription>
          </DialogHeader>
          {["Steps", "Origin", "What yes means", "What no means", "What later means", "History"].map((heading) => (
            <section key={heading} className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">{heading}</h3>
              <p className="text-sm text-muted-foreground">
                The package is merged on the main branch and its checks are green; the release waits for the owner's word.
              </p>
            </section>
          ))}
          <DialogFooter sticky showCloseButton closeLabel="Later">
            <Button>Release</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "DialogClose",
    component: "DialogClose",
    root: '[data-slot="dialog-close"]',
    isIsolated: true,
    render: () => (
      <Dialog defaultOpen>
        <DialogContent showCloseButton={false}>
          <DialogTitle>Saved</DialogTitle>
          <DialogDescription>The page is saved.</DialogDescription>
          <DialogClose asChild>
            <Button variant="secondary">Done</Button>
          </DialogClose>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    name: "DropdownMenu",
    component: "DropdownMenu",
    root: '[data-slot="dropdown-menu-content"]',
    isIsolated: true,
    render: () => (
      <DropdownMenu defaultOpen modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">Options</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56">
          <DropdownMenuLabel>Page</DropdownMenuLabel>
          <DropdownMenuGroup>
            <DropdownMenuItem>
              <FileText />
              Duplicate
              <DropdownMenuShortcut>⌘D</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem inset>Move to</DropdownMenuItem>
            <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked>Full width</DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value="small">
            <DropdownMenuRadioItem value="small">Small text</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="large">Large text</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuSub defaultOpen>
            <DropdownMenuSubTrigger>Export</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem>PDF</DropdownMenuItem>
              <DropdownMenuItem>Markdown</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  },
  {
    name: "DropdownMenu[size=touch]",
    component: "DropdownMenu",
    root: '[data-slot="dropdown-menu-content"]',
    isIsolated: true,
    render: () => (
      <DropdownMenu defaultOpen modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="touch">Options</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent size="touch" className="w-56">
          <DropdownMenuItem>
            <FileText />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked>Full width</DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value="small">
            <DropdownMenuRadioItem value="small">Small text</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Export</DropdownMenuSubTrigger>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  },
  ...axis("emptyMediaVariants", "variant", '[data-slot="empty"]', (variant) => (
    <Empty className="w-96">
      <EmptyHeader>
        <EmptyMedia variant={variant as "default"}>
          <Inbox />
        </EmptyMedia>
        <EmptyTitle>No pages yet</EmptyTitle>
        <EmptyDescription>Create the first page of the workspace.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm">New page</Button>
      </EmptyContent>
    </Empty>
  )),
  ...axis("fieldVariants", "orientation", '[data-slot="field"]', (orientation) => (
    <FieldSet className="w-96">
      <FieldLegend>Profile</FieldLegend>
      <FieldDescription>Shown to the workspace.</FieldDescription>
      <FieldGroup>
        <Field orientation={orientation as "vertical"}>
          <FieldLabel htmlFor={`name-${orientation}`}>Name</FieldLabel>
          <Input id={`name-${orientation}`} defaultValue="Ada" />
        </Field>
        <FieldSeparator>or</FieldSeparator>
        <Field orientation={orientation as "vertical"} data-invalid>
          <FieldContent>
            <FieldTitle>E-mail</FieldTitle>
            <FieldDescription>Used to sign in.</FieldDescription>
          </FieldContent>
          <Input aria-label="E-mail" aria-invalid defaultValue="ada@" />
          <FieldError>Enter a full address.</FieldError>
        </Field>
      </FieldGroup>
    </FieldSet>
  )),
  {
    name: "FieldError[errors]",
    component: "FieldError",
    root: '[data-slot="field-error"]',
    render: () => <FieldError errors={[{ message: "Too short." }, { message: "Needs a digit." }]} />,
  },
  {
    name: "Input",
    component: "Input",
    root: '[data-slot="input"]',
    render: () => (
      <div className="flex w-80 flex-col gap-2">
        <Input aria-label="Title" placeholder="Untitled" />
        <Input aria-label="Invalid" aria-invalid defaultValue="?" />
        <Input aria-label="Disabled" disabled defaultValue="Locked" />
        <Input aria-label="File" type="file" />
      </div>
    ),
  },
  ...axis("inputGroupAddonVariants", "align", '[data-slot="input-group"]', (align) => (
    <InputGroup className="w-80">
      {align.startsWith("block") ? (
        <InputGroupTextarea aria-label="Note" defaultValue="A note" />
      ) : (
        <InputGroupInput aria-label="Search" placeholder="Search" />
      )}
      <InputGroupAddon align={align as "inline-start"}>
        <Search />
        <InputGroupText>Find</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  )),
  ...axis("inputGroupButtonVariants", "size", '[data-slot="input-group"]', (size) => (
    <InputGroup className="w-80">
      <InputGroupInput aria-label="Link" defaultValue="https://example.com" />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size={size as "xs"} aria-label="Copy">
          {size.startsWith("icon") ? <FileText /> : "Copy"}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )),
  ...matrix("itemVariants", '[data-slot="item"]', ({ variant, size }) => (
    <ItemGroup className="w-96">
      <Item variant={variant as "default"} size={size as "default"}>
        <ItemHeader>Project</ItemHeader>
        <ItemMedia variant="icon">
          <Folder />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>Roadmap</ItemTitle>
          <ItemDescription>Updated today</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button size="sm" variant="outline">
            Open
          </Button>
        </ItemActions>
        <ItemFooter>3 pages</ItemFooter>
      </Item>
      <ItemSeparator />
    </ItemGroup>
  )),
  ...axis("itemMediaVariants", "variant", '[data-slot="item-media"]', (variant) => (
    <Item className="w-96">
      <ItemMedia variant={variant as "default"}>{variant === "image" ? <img src={PIXEL} alt="" /> : <Bell />}</ItemMedia>
      <ItemContent>
        <ItemTitle>Reminder</ItemTitle>
      </ItemContent>
    </Item>
  )),
  {
    name: "Kbd",
    component: "Kbd",
    root: '[data-slot="kbd-group"]',
    render: () => (
      <KbdGroup>
        <Kbd>⌘</Kbd>
        <Kbd>K</Kbd>
      </KbdGroup>
    ),
  },
  {
    name: "Label",
    component: "Label",
    root: '[data-slot="label"]',
    render: () => (
      <div className="flex items-center gap-2">
        <Checkbox id="label-terms" />
        <Label htmlFor="label-terms">Accept the terms</Label>
      </div>
    ),
  },
  {
    name: "Popover",
    component: "Popover",
    root: '[data-slot="popover-content"]',
    isIsolated: true,
    render: () => (
      <Popover defaultOpen>
        <PopoverAnchor asChild>
          <span>Anchor</span>
        </PopoverAnchor>
        <PopoverTrigger asChild>
          <Button variant="outline">Filter</Button>
        </PopoverTrigger>
        <PopoverContent>
          <PopoverHeader>
            <PopoverTitle>Filter</PopoverTitle>
            <PopoverDescription>Show pages changed this week.</PopoverDescription>
          </PopoverHeader>
        </PopoverContent>
      </Popover>
    ),
  },
  {
    name: "Progress",
    component: "Progress",
    root: '[data-slot="progress"]',
    render: () => <Progress value={60} aria-label="Done" className="w-80" />,
  },
  {
    name: "RadioGroup",
    component: "RadioGroup",
    root: '[data-slot="radio-group"]',
    render: () => (
      <RadioGroup defaultValue="weekly" aria-label="Report frequency">
        {["daily", "weekly", "monthly"].map((value) => (
          <div key={value} className="flex items-center gap-2 text-ui">
            <RadioGroupItem value={value} id={`frequency-${value}`} />
            <Label htmlFor={`frequency-${value}`}>{value}</Label>
          </div>
        ))}
        <div className="flex items-center gap-2 text-ui">
          <RadioGroupItem value="never" id="frequency-never" disabled />
          <Label htmlFor="frequency-never">never</Label>
        </div>
      </RadioGroup>
    ),
  },
  {
    name: "ScrollArea",
    component: "ScrollArea",
    root: '[data-slot="scroll-area"]',
    render: () => (
      <ScrollArea className="h-24 w-64 rounded-md border">
        <div className="w-96 p-3 text-ui">
          {Array.from({ length: 8 }, (_, line) => (
            <p key={line}>Line {line + 1} of the changelog</p>
          ))}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    ),
  },
  {
    name: "ScrollArea[scrollbars=horizontal]",
    component: "ScrollArea",
    root: '[data-slot="scroll-area"]',
    render: () => (
      <ScrollArea scrollbars="horizontal" className="w-64 rounded-md border">
        <div className="flex w-max gap-2 p-3">
          {Array.from({ length: 8 }, (_, card) => (
            <div key={card} className="w-24 shrink-0 rounded-md bg-muted p-2 text-ui">
              Card {card + 1}
            </div>
          ))}
        </div>
      </ScrollArea>
    ),
  },
  ...(["default", "sm", "touch"] as const).map(
    (size): GalleryCase => ({
      name: `SelectTrigger[size=${size}]`,
      component: "SelectTrigger",
      root: `[data-slot="select-trigger"][data-size="${size}"]`,
      render: () => (
        <Select defaultValue="table">
          <SelectTrigger size={size} aria-label="View" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="table">Table</SelectItem>
          </SelectContent>
        </Select>
      ),
    }),
  ),
  {
    name: "Select",
    component: "Select",
    root: '[data-slot="select-content"]',
    isIsolated: true,
    render: () => (
      <Select defaultValue="table" defaultOpen>
        <SelectTrigger aria-label="View" className="w-48">
          <SelectValue placeholder="View" />
        </SelectTrigger>
        <SelectContent>
          <SelectScrollUpButton />
          <SelectGroup>
            <SelectLabel>Views</SelectLabel>
            <SelectItem value="table">
              <FileText />
              Table
            </SelectItem>
            <SelectItem value="board">Board</SelectItem>
            <SelectItem value="list" disabled>
              List
            </SelectItem>
          </SelectGroup>
          <SelectSeparator />
          <SelectItem value="calendar">Calendar</SelectItem>
          <SelectScrollDownButton />
        </SelectContent>
      </Select>
    ),
  },
  {
    name: "Select[size=touch]",
    component: "Select",
    root: '[data-slot="select-content"]',
    isIsolated: true,
    render: () => (
      <Select defaultValue="table" defaultOpen>
        <SelectTrigger aria-label="View" size="touch" className="w-48">
          <SelectValue placeholder="View" />
        </SelectTrigger>
        <SelectContent position="popper" size="touch">
          <SelectItem value="table">Table</SelectItem>
          <SelectItem value="board">Board</SelectItem>
        </SelectContent>
      </Select>
    ),
  },
  {
    name: "Select[size=touch-compact]",
    component: "Select",
    root: '[data-slot="select-trigger"]',
    render: () => (
      <Select defaultValue="table">
        <SelectTrigger aria-label="View" size="touch-compact" className="w-48">
          <SelectValue placeholder="View" />
        </SelectTrigger>
        <SelectContent position="popper" size="touch">
          <SelectItem value="table">Table</SelectItem>
          <SelectItem value="board">Board</SelectItem>
        </SelectContent>
      </Select>
    ),
  },
  {
    name: "Separator",
    component: "Separator",
    root: '[data-slot="separator"]',
    render: () => (
      <div className="flex h-8 w-80 flex-col gap-2">
        <Separator />
        <div className="flex h-4 gap-2">
          <span>Pages</span>
          <Separator orientation="vertical" />
          <span>Files</span>
        </div>
      </div>
    ),
  },
  ...(["top", "right", "bottom", "left"] as const).map(
    (side): GalleryCase => ({
      name: `Sheet[side=${side}]`,
      component: "Sheet",
      root: `[data-slot="sheet-content"]`,
      isIsolated: true,
      render: () => (
        <Sheet defaultOpen>
          <SheetTrigger asChild>
            <Button variant="outline">Open</Button>
          </SheetTrigger>
          <SheetContent side={side}>
            <SheetHeader>
              <SheetTitle>Page settings</SheetTitle>
              <SheetDescription>Layout and sharing.</SheetDescription>
            </SheetHeader>
            <SheetFooter>
              <SheetClose asChild>
                <Button variant="secondary">Close</Button>
              </SheetClose>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      ),
    }),
  ),
  {
    name: "SheetMenu",
    component: "SheetMenu",
    root: '[data-slot="sheet-menu"]',
    isIsolated: true,
    render: () => (
      <Sheet defaultOpen>
        <SheetTrigger asChild>
          <Button variant="outline">Menu</Button>
        </SheetTrigger>
        <SheetContent side="right" showCloseButton={false} className="gap-0">
          <SheetHeader className="flex-row items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
            <SheetTitle>Workspace</SheetTitle>
            <SheetClose asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X aria-hidden="true" />
              </Button>
            </SheetClose>
          </SheetHeader>
          <nav aria-label="Main" className="p-2">
            <SheetMenu>
              <SheetMenuItem>
                <SheetMenuButton isActive>
                  <House aria-hidden="true" />
                  <span>Home</span>
                </SheetMenuButton>
              </SheetMenuItem>
              <SheetMenuItem>
                <SheetMenuButton>
                  <Inbox aria-hidden="true" />
                  <span>Inbox</span>
                </SheetMenuButton>
              </SheetMenuItem>
              <SheetMenuItem>
                <SheetMenuButton disabled>
                  <Settings aria-hidden="true" />
                  <span>Settings</span>
                </SheetMenuButton>
              </SheetMenuItem>
            </SheetMenu>
          </nav>
          <SheetFooter className="border-t px-2 py-2">
            <SheetMenu>
              <SheetMenuItem>
                <SheetMenuButton>
                  <LogOut aria-hidden="true" />
                  <span>Sign out</span>
                </SheetMenuButton>
              </SheetMenuItem>
            </SheetMenu>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    ),
  },
  ...(["offcanvas", "icon", "none"] as const).map(
    (collapsible): GalleryCase => ({
      name: `Sidebar[collapsible=${collapsible}]`,
      component: "Sidebar",
      root: collapsible === "none" ? '[data-slot="sidebar"]' : '[data-slot="sidebar-container"]',
      isIsolated: true,
      render: () => <SidebarDemo collapsible={collapsible} />,
    }),
  ),
  ...(["floating", "inset"] as const).map(
    (variant): GalleryCase => ({
      name: `Sidebar[variant=${variant}]`,
      component: "Sidebar",
      root: `[data-slot="sidebar"][data-variant="${variant}"]`,
      isIsolated: true,
      render: () => <SidebarDemo variant={variant} />,
    }),
  ),
  {
    name: "Sidebar[side=right]",
    component: "Sidebar",
    root: '[data-slot="sidebar"][data-side="right"]',
    isIsolated: true,
    render: () => <SidebarDemo side="right" />,
  },
  ...combine(CVA_AXES["sidebarMenuButtonVariants"]?.axes ?? {}).map(
    (options): GalleryCase => ({
      name: `SidebarMenuButton[${describeOptions(options)}]`,
      component: "SidebarMenuButton",
      options,
      root: '[data-slot="sidebar-menu-button"]',
      render: () => (
        <SidebarProvider defaultOpen className="min-h-0">
          <SidebarMenu className="w-60">
            <SidebarMenuItem>
              <SidebarMenuButton variant={options["variant"] as "default"} size={options["size"] as "default"}>
                <Inbox />
                <span>Inbox</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarProvider>
      ),
    }),
  ),
  {
    name: "Skeleton",
    component: "Skeleton",
    root: '[data-slot="skeleton"]',
    render: () => (
      <div className="flex w-80 flex-col gap-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
    ),
  },
  {
    name: "Toaster",
    component: "Toaster",
    root: "section[aria-label]",
    render: () => <Toaster />,
  },
  {
    name: "Spinner",
    component: "Spinner",
    root: '[role="status"]',
    render: () => <Spinner />,
  },
  ...(["default", "sm"] as const).map(
    (size): GalleryCase => ({
      name: `Switch[size=${size}]`,
      component: "Switch",
      root: `[data-slot="switch"][data-size="${size}"]`,
      render: () => (
        <div className="flex items-center gap-3">
          <Switch size={size} aria-label="Off" />
          <Switch size={size} aria-label="On" defaultChecked />
          <Switch size={size} aria-label="Disabled" disabled />
        </div>
      ),
    }),
  ),
  {
    name: "Table",
    component: "Table",
    root: '[data-slot="table"]',
    render: () => (
      <Table className="w-full max-w-[32rem]">
        <TableCaption>Invoices of October</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Number</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>INV-001</TableCell>
            <TableCell>Paid</TableCell>
            <TableCell className="text-right">1,200</TableCell>
          </TableRow>
          <TableRow data-state="selected">
            <TableCell>INV-002</TableCell>
            <TableCell>Due</TableCell>
            <TableCell className="text-right">300</TableCell>
          </TableRow>
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2}>Total</TableCell>
            <TableCell className="text-right">1,500</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    ),
  },
  ...axis("tabsListVariants", "size", '[data-slot="tabs"]', (size) => (
    <Tabs defaultValue="pages" className="w-96">
      <TabsList size={size as "default"}>
        <TabsTrigger value="pages">Pages</TabsTrigger>
        <TabsTrigger value="files">Files</TabsTrigger>
      </TabsList>
      <TabsContent value="pages">Twelve pages.</TabsContent>
    </Tabs>
  )),
  ...axis("tabsListVariants", "variant", '[data-slot="tabs"]', (variant) => (
    <Tabs defaultValue="pages" className="w-96">
      <TabsList variant={variant as "default"}>
        <TabsTrigger value="pages">Pages</TabsTrigger>
        <TabsTrigger value="files">Files</TabsTrigger>
        <TabsTrigger value="trash" disabled>
          Trash
        </TabsTrigger>
      </TabsList>
      <TabsContent value="pages">Twelve pages.</TabsContent>
      <TabsContent value="files">Three files.</TabsContent>
    </Tabs>
  )),
  // The scrollable list has more tabs than fit its 288 px grid cell and scrolls; the plain one has as many as fit.
  ...axis("tabsListVariants", "scrollable", '[data-slot="tabs"]', (scrollable) => (
    <div className="grid w-72">
      <Tabs defaultValue="invoices">
        <TabsList scrollable={scrollable === "true"}>
          {(scrollable === "true" ? ["Overview", "Projects", "Tasks", "Documents", "Invoices", "Settings"] : ["Tasks", "Invoices"]).map((tab) => (
            <TabsTrigger key={tab} value={tab.toLowerCase()}>
              {tab}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="invoices">Four invoices.</TabsContent>
      </Tabs>
    </div>
  )),
  {
    name: "Tabs[orientation=vertical]",
    component: "Tabs",
    root: '[data-slot="tabs"][data-orientation="vertical"]',
    render: () => (
      <Tabs defaultValue="pages" orientation="vertical">
        <TabsList>
          <TabsTrigger value="pages">Pages</TabsTrigger>
          <TabsTrigger value="files">Files</TabsTrigger>
        </TabsList>
        <TabsContent value="pages">Twelve pages.</TabsContent>
      </Tabs>
    ),
  },
  {
    name: "Textarea",
    component: "Textarea",
    root: '[data-slot="textarea"]',
    render: () => <Textarea aria-label="Comment" placeholder="Add a comment" className="w-80" />,
  },
  {
    name: "Tooltip",
    component: "Tooltip",
    root: '[data-slot="tooltip-content"]',
    isIsolated: true,
    render: () => (
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Notifications">
              <Bell />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Notifications</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    ),
  },
];

function FilterRow({ isActive }: { isActive: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <FilterChip label="Status:" value={isActive ? "Failed" : "all"} isActive={isActive} icon={<CircleCheck aria-hidden="true" />}>
        <DropdownMenuRadioGroup value={isActive ? "failed" : "all"}>
          <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="failed">Failed</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </FilterChip>
      <FilterChipAdd>
        <DropdownMenuItem>Date</DropdownMenuItem>
      </FilterChipAdd>
    </div>
  );
}

const NOTION_CASES: readonly GalleryCase[] = [
  {
    name: "AsidePanel[closed]",
    component: "AsidePanelToggle",
    root: '[data-slot="aside-panel-toggle"][aria-expanded="false"]',
    isIsolated: true,
    render: () => <AsidePanelDemo initialState={{ isOpen: false, width: "standard" }} />,
  },
  ...(["standard", "half"] as const).map(
    (width): GalleryCase => ({
      name: `AsidePanel[width=${width}]`,
      component: "AsidePanel",
      // On a phone the kept state never opens the panel, so the page shows the closed shell there.
      root: `[data-slot="aside-panel"][data-width="${width}"], [data-slot="aside-panel-toggle"]`,
      isIsolated: true,
      render: () => <AsidePanelDemo initialState={{ isOpen: true, width }} />,
    }),
  ),
  {
    name: "AsidePanel[sheet]",
    component: "AsidePanelProvider",
    // A click on the toggle opens the sheet on a phone and the panel on a wide screen.
    root: '[data-slot="aside-panel-sheet"], [data-slot="aside-panel-toggle"]',
    isIsolated: true,
    clickToOpen: '[data-slot="aside-panel-toggle"]',
    render: () => <AsidePanelDemo initialState={{ isOpen: false, width: "standard" }} />,
  },
  {
    name: "Code",
    component: "Code",
    root: '[data-slot="code"]',
    render: () => (
      <p className="text-ui">
        Run <Code>npm ci</Code> first.
      </p>
    ),
  },
  ...[false, true].map(
    (wrap): GalleryCase => ({
      name: `CodeBlock[wrap=${String(wrap)}]`,
      component: "CodeBlock",
      root: '[data-slot="code-block"]',
      render: () => (
        <CodeBlock label="Deploy log" wrap={wrap} className="w-80">
          {"$ softure-deploy release --environment production --version 0.4.7\nRelease 0.4.7 is live."}
        </CodeBlock>
      ),
    }),
  ),
  {
    name: "CopyButton",
    component: "CopyButton",
    root: '[data-slot="copy-button"]',
    render: () => (
      <div className="flex w-96 items-center gap-2">
        <CodeBlock className="min-w-0 flex-1">https://app.example.test/api/mcp</CodeBlock>
        <CopyButton value="https://app.example.test/api/mcp" label="Copy URL" copiedLabel="Copied" />
      </div>
    ),
  },
  {
    name: "HelpTooltip",
    component: "HelpTooltip",
    root: '[data-slot="help-tooltip-trigger"]',
    render: () => (
      <div className="flex w-80 flex-col gap-1.5">
        <div className="flex items-center gap-1">
          <Label htmlFor="gallery-help-email">Email</Label>
          <HelpTooltip label="Help for Email" hintId="gallery-help-email-hint">
            The address we send receipts to. Use your work address.
          </HelpTooltip>
        </div>
        <Input id="gallery-help-email" type="email" aria-describedby="gallery-help-email-hint" defaultValue="ada@example.test" />
      </div>
    ),
  },
  {
    name: "StarRating",
    component: "StarRating",
    root: '[data-slot="star-rating"]',
    render: () => (
      <div className="flex flex-col gap-2">
        <StarRating value={4} />
        <StarRating value={null} />
        <StarRating value={3} label="Your rating" onValueChange={() => undefined} isClearable />
        <StarRating value={5} label="Your rating" size="touch" onValueChange={() => undefined} />
      </div>
    ),
  },
  {
    name: "TableViewSettings",
    component: "TableViewSettings",
    root: '[data-slot="table-view-settings-trigger"]',
    render: () => (
      <div className="flex w-full max-w-[32rem] flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Invoices</span>
          <TableViewSettings label="Invoice table settings" columns={GALLERY_TABLE_COLUMNS} onChange={() => undefined} />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>INV-001</TableCell>
              <TableCell className="text-right">1,200</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    ),
  },
  {
    name: "TableViewSettingsOpen",
    component: "TableViewSettings",
    root: '[data-slot="table-view-settings"]',
    isIsolated: true,
    render: () => (
      <div className="flex w-72 justify-end">
        <TableViewSettings defaultOpen canReorder columns={GALLERY_TABLE_COLUMNS} onChange={() => undefined} onReorder={() => undefined} />
      </div>
    ),
  },
  {
    name: "DatePicker",
    component: "DatePicker",
    root: '[data-slot="date-picker-trigger"]',
    render: () => (
      <div className="flex w-80 flex-col gap-1.5">
        <Label htmlFor="gallery-date-due">Due</Label>
        <DatePicker id="gallery-date-due" name="due" defaultValue="2031-03-14" />
        <Label htmlFor="gallery-date-publish">Publish at</Label>
        <DateTimePicker id="gallery-date-publish" name="publishAt" defaultValue="2031-03-14T09:30" timeZone="Europe/Warsaw" />
        <Label htmlFor="gallery-date-remind">Remind at</Label>
        <DateTimePicker id="gallery-date-remind" name="remindAt" />
      </div>
    ),
  },
  {
    name: "DateTimePicker",
    component: "DateTimePicker",
    root: '[data-slot="date-picker-calendar"]',
    isIsolated: true,
    render: () => (
      <div className="flex w-72 flex-col gap-1.5">
        <Label htmlFor="gallery-date-open">Publish at</Label>
        <DateTimePicker
          id="gallery-date-open"
          defaultOpen
          defaultValue="2031-03-14T09:30"
          min="2031-03-05T08:00"
          max="2031-04-20T18:00"
          minuteStep={15}
          timeZone="Europe/Warsaw"
        />
      </div>
    ),
  },
  {
    name: "TableSortHead",
    component: "TableSortHead",
    root: '[data-slot="table"]',
    render: () => (
      <Table className="w-full max-w-[32rem]">
        <TableHeader>
          <TableRow>
            <TableSortHead direction="none" onSortChange={() => undefined}>
              Number
            </TableSortHead>
            <TableHead>Status</TableHead>
            <TableSortHead direction="descending" onSortChange={() => undefined} align="end">
              Amount
            </TableSortHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>INV-001</TableCell>
            <TableCell>Paid</TableCell>
            <TableCell className="text-right">1,200</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>INV-002</TableCell>
            <TableCell>Due</TableCell>
            <TableCell className="text-right">300</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    ),
  },
  {
    name: "Prose",
    component: "Prose",
    root: '[data-slot="prose"]',
    render: () => (
      <Prose className="w-96">
        <h2>Getting started</h2>
        <p>
          Connect a source, pick the folders to share, then add the connector. Read the <a href="#guide">full guide</a>{" "}
          or run <code>npm ci</code> first.
        </p>
        <ol>
          <li>Open the panel</li>
          <li>Pick folders</li>
        </ol>
        <pre>
          <code>https://app.example.test/api/mcp</code>
        </pre>
        <blockquote>Nothing is shared before you pick.</blockquote>
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Read-only</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>get_note</td>
              <td>yes</td>
            </tr>
          </tbody>
        </table>
      </Prose>
    ),
  },
  ...(["compact", "roomy"] as const).flatMap((density) =>
    (["page", "tinted"] as const).map(
      (surface): GalleryCase => ({
        name: `List[density=${density},surface=${surface}]`,
        component: "List",
        root: '[data-slot="list"]',
        render: () => (
          <div data-density={density} className={surface === "tinted" ? "w-64 rounded-lg bg-secondary p-1" : "w-64"}>
            <List as="ol" surface={surface} aria-label="Days">
              {["Mon 3 March", "Tue 4 March", "Wed 5 March"].map((day) => (
                <ListItem key={day}>
                  <ListRow asChild>
                    <button type="button">{day}</button>
                  </ListRow>
                </ListItem>
              ))}
            </List>
          </div>
        ),
      }),
    ),
  ),
  {
    name: "ListEntry",
    component: "ListEntry",
    root: '[data-gallery-list-entry]',
    render: () => (
      <div data-gallery-list-entry="" className="w-full max-w-lg">
        <List aria-label="Deploys">
          <ListItem>
            <ListEntry
              href="#deploy-42"
              title="Nightly deploy of the billing service"
              details={
                <>
                  <span>main · 4c1e2a9</span>
                  <span>Started 4 min ago by the scheduler</span>
                </>
              }
              status={<ResultBadge tone="danger">Failed</ResultBadge>}
              actions={
                <>
                  <Button variant="ghost" size="icon-sm" aria-label="Retry">
                    <RotateCw />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Delete">
                    <X />
                  </Button>
                </>
              }
            />
          </ListItem>
          <ListItem>
            <ListEntry
              href="#deploy-41"
              title="Preview deploy of the docs"
              details={<span>docs · 9b07d3e</span>}
              actions={
                <Button variant="ghost" size="icon-sm" aria-label="Delete preview">
                  <Trash2 />
                </Button>
              }
            />
          </ListItem>
          <ListItem>
            <ListEntry
              title="Weekly backup"
              details={<span>Every Sunday at 03:00</span>}
              status={
                <>
                  <ResultBadge tone="muted" isSpinning>
                    Running
                  </ResultBadge>
                  <ResultBadge tone="success">Verified</ResultBadge>
                </>
              }
            />
          </ListItem>
        </List>
      </div>
    ),
  },
  {
    name: "ListEntry[external]",
    component: "ListEntry",
    root: '[data-gallery-list-entry-external]',
    render: () => (
      <div data-gallery-list-entry-external="" className="flex w-full max-w-lg flex-col gap-2">
        <List aria-label="Pull requests">
          <ListItem>
            <ListEntry
              href="#pull-42"
              external={{ icon: <GitHubIcon />, label: "GitHub" }}
              title="Fix the nightly deploy"
              details={<span>#42 · opened 2 h ago</span>}
              status={<ResultBadge tone="success">Merged</ResultBadge>}
            />
          </ListItem>
          <ListItem>
            <ListEntry href="#run-7" external title="Workflow run 7" details={<span>ci · 6 min</span>} />
          </ListItem>
          <ListItem>
            <ListEntry href="#deploy-40" title="Deploy 40 (in the app)" details={<span>main · 1d2c3b4</span>} />
          </ListItem>
        </List>
        <p className="px-2 text-ui text-muted-foreground">
          Released in{" "}
          <ExternalTextLink href="#release" icon={<GitHubIcon />} label="GitHub">
            v0.51.0
          </ExternalTextLink>
          , docs on{" "}
          <ExternalTextLink href="#docs">the website</ExternalTextLink>.
        </p>
      </div>
    ),
  },
  {
    name: "ExternalLinkProvider",
    component: "ExternalLinkProvider",
    root: '[data-gallery-external-link-provider]',
    render: () => (
      <ExternalLinkProvider messages={{ newTab: "leaves the app in a new tab", newTabAt: "leaves the app for {destination}" }}>
        <div data-gallery-external-link-provider="" className="flex w-full max-w-lg flex-col gap-2 px-2 text-ui">
          <p className="text-destructive">
            CI failed on{" "}
            <ExternalTextLink href="#run-9" icon={<GitHubIcon />} label="GitHub">
              run 9
            </ExternalTextLink>
          </p>
          <a href="#status" target="_blank" rel="noreferrer" className="underline decoration-border underline-offset-2">
            Status page
            <ExternalLinkHint />
          </a>
        </div>
      </ExternalLinkProvider>
    ),
  },
  {
    name: "ListEntry[wide]",
    component: "ListEntry",
    root: '[data-slot="list-entry"]',
    render: () => (
      <div className="w-full max-w-lg">
        <ListEntry
          title="Release theme-notion 0.34.0?"
          details={<span>Asked 2 min ago</span>}
          status={<ResultBadge tone="warning">Waiting</ResultBadge>}
          actions={
            <form data-row-wide="" className="flex flex-col gap-2" aria-label="Answer">
              <span className="text-ui text-muted-foreground">Confirm the release with a sentence.</span>
              <div className="flex gap-2">
                <Button size="sm">Release</Button>
                <Button size="sm" variant="ghost">
                  Later
                </Button>
              </div>
            </form>
          }
        />
      </div>
    ),
  },
  {
    name: "ListEntry[menu]",
    component: "ListEntry",
    root: '[data-gallery-list-entry-menu]',
    render: () => (
      <div data-gallery-list-entry-menu="" className="w-full max-w-lg">
        <List aria-label="Webhooks">
          <ListItem>
            <ListEntry
              title="Billing events"
              details={<span>https://hooks.example.com/billing</span>}
              status={<ResultBadge tone="success">Delivered</ResultBadge>}
              actions={<Switch size="touch" defaultChecked aria-label="Send events" className="md:m-0 md:h-4 md:w-[26px]" />}
              menu={
                <RowActionsMenu
                  actions={[
                    { label: "Test", onSelect: () => undefined },
                    { label: "Replace token", onSelect: () => undefined },
                    { label: "Copy address", onSelect: () => undefined },
                  ]}
                  destructiveAction={{
                    label: "Delete",
                    onSelect: () => undefined,
                    confirm: { title: "Delete this webhook?", confirmLabel: "Delete", cancelLabel: "Keep" },
                  }}
                />
              }
            />
          </ListItem>
        </List>
      </div>
    ),
  },
  {
    name: "ListEntry[sideLayout=inline]",
    component: "ListEntry",
    root: '[data-gallery-list-entry-inline]',
    render: () => (
      <div data-gallery-list-entry-inline="" className="w-full max-w-lg">
        <List aria-label="Watched repositories">
          <ListItem>
            <ListEntry
              sideLayout="inline"
              title="softure/ai"
              details={<span>Watched since 3 March</span>}
              status={<ResultBadge tone="success">Readable</ResultBadge>}
              actions={
                <Button variant="ghost" size="icon-sm" aria-label="Stop watching">
                  <Trash2 />
                </Button>
              }
            />
          </ListItem>
          <ListItem>
            <ListEntry
              sideLayout="inline"
              title="softure/skills"
              details={<span>Watched since 5 March</span>}
              status={<ResultBadge tone="warning">No access</ResultBadge>}
              actions={
                <Button variant="ghost" size="icon-sm" aria-label="Retry">
                  <RotateCw />
                </Button>
              }
              menu={
                <RowActionsMenu
                  actions={[{ label: "Copy address", onSelect: () => undefined }]}
                  destructiveAction={{ label: "Stop watching", onSelect: () => undefined }}
                />
              }
            />
          </ListItem>
        </List>
      </div>
    ),
  },
  {
    name: "ResultBadge",
    component: "ResultBadge",
    root: '[data-gallery-result-badges]',
    render: () => (
      <div data-gallery-result-badges="" className="flex flex-wrap gap-2">
        <ResultBadge tone="success">Passed</ResultBadge>
        <ResultBadge tone="warning">Flaky</ResultBadge>
        <ResultBadge tone="danger">Failed</ResultBadge>
        <ResultBadge tone="muted">Skipped</ResultBadge>
        <ResultBadge tone="default">Queued</ResultBadge>
        <ResultBadge tone="success" icon={Rocket}>
          Deployed
        </ResultBadge>
      </div>
    ),
  },
  ...(["page", "tinted"] as const).map(
    (surface): GalleryCase => ({
      name: `ListGroup[surface=${surface}]`,
      component: "ListGroup",
      root: '[data-list-group-scroll]',
      render: () => (
        <div data-list-group-scroll="" className={surface === "tinted" ? "h-40 w-64 overflow-y-auto rounded-lg bg-secondary" : "h-40 w-64 overflow-y-auto"}>
          {[
            { country: "France", days: ["Mon 3 March", "Tue 4 March", "Wed 5 March", "Thu 6 March", "Fri 7 March"] },
            { country: "Spain", days: ["Sat 8 March", "Sun 9 March", "Mon 10 March", "Tue 11 March", "Wed 12 March"] },
          ].map(({ country, days }) => (
            <ListGroup key={country}>
              <ListGroupHeading surface={surface} asChild>
                <h3>{country}</h3>
              </ListGroupHeading>
              <List as="ol" surface={surface} aria-label={`Days in ${country}`}>
                {days.map((day) => (
                  <ListItem key={day}>
                    <ListRow asChild>
                      <button type="button">{day}</button>
                    </ListRow>
                  </ListItem>
                ))}
              </List>
            </ListGroup>
          ))}
        </div>
      ),
    }),
  ),
  ...(["row", "handle", "activator"] as const).map(
    (dragBy): GalleryCase => ({
      name: `SortableList[dragBy=${dragBy}]`,
      component: "SortableList",
      root: '[data-slot="sortable-list"]',
      render: () => (
        <SortableList label="Stages" items={["plan", "build", "ship"]} onReorder={() => undefined} dragBy={dragBy} className="w-64">
          {["plan", "build", "ship"].map((id) => (
            <SortableItem key={id} id={id} className="flex items-center gap-2 px-2 py-1 text-ui">
              {dragBy === "handle" ? <SortableHandle /> : null}
              {dragBy === "activator" ? (
                <SortableActivator>
                  <button type="button">{id}</button>
                </SortableActivator>
              ) : (
                id
              )}
            </SortableItem>
          ))}
        </SortableList>
      ),
    }),
  ),
  ...(["scroll", "stack"] as const).map(
    (layout): GalleryCase => ({
      name: `Board[layout=${layout}]`,
      component: "Board",
      root: '[data-slot="board"]',
      render: () => (
        <Board
          label="Plan"
          layout={layout}
          columns={[
            { id: "backlog", label: "Backlog", items: ["copy", "pricing"] },
            { id: "next", label: "Next", items: ["launch"] },
            { id: "ordered", label: "Ordered", items: [], accepts: () => false },
          ]}
          onMove={() => undefined}
          renderCard={(id) => <span className="font-medium">{id}</span>}
          className="w-[42rem]"
        />
      ),
    }),
  ),
  {
    name: "Board[layout=fill]",
    component: "Board",
    root: '[data-slot="board"]',
    render: () => (
      <Board
        label="Plan"
        layout="fill"
        columns={[
          { id: "backlog", label: "Backlog", items: ["copy"] },
          {
            id: "next",
            label: "Next",
            sections: [
              {
                id: "launch",
                label: "Launch plan",
                header: (
                  <>
                    <span className="font-medium">Launch plan</span>
                    <span className="text-small text-muted-foreground tabular-nums">1/2</span>
                  </>
                ),
                items: ["pricing", "launch"],
                isOpenInitially: true,
              },
              { id: "hiring", label: "Hiring plan", header: <span className="font-medium">Hiring plan</span>, items: ["post"] },
            ],
          },
        ]}
        onMove={() => undefined}
        renderCard={(id) => <span className="font-medium">{id}</span>}
        renderColumnHeader={(columnId) =>
          columnId === "next" ? (
            <Button size="sm" className="w-full">
              Send these
            </Button>
          ) : null
        }
        className="w-[42rem]"
      />
    ),
  },
  {
    name: "DetailTable",
    component: "DetailTable",
    root: '[data-slot="detail-table"]',
    render: () => (
      <DetailTable
        label="Invoice details"
        rows={[
          { key: "number", label: "Number", value: "INV-001" },
          { key: "due", label: "Due", value: "3 November" },
        ]}
      />
    ),
  },
  ...[false, true].map(
    (isActive): GalleryCase => ({
      name: `FilterChip[isActive=${String(isActive)}]`,
      component: "FilterChip",
      root: '[data-slot="filter-chip"]',
      render: () => <FilterRow isActive={isActive} />,
    }),
  ),
  {
    name: "FilterChip[open]",
    component: "FilterChipAdd",
    root: '[data-slot="filter-chip-add"]',
    isIsolated: true,
    clickToOpen: '[data-slot="filter-chip"]',
    render: () => (
      <div className="p-6">
        <FilterRow isActive />
      </div>
    ),
  },
  {
    name: "FoldRow",
    component: "FoldRow",
    root: '[data-slot="fold-row"]',
    render: () => (
      <FoldRow
        title="Website redesign"
        facts={["12 pages", "3 owners"]}
        badges={[
          { key: "late", text: "Late", tone: "danger" },
          { key: "paid", text: "Paid", tone: "success" },
          { key: "note", text: "Note" },
        ]}
        detailsLabel="Project details"
        details={[{ key: "lead", label: "Lead", value: "Ada" }]}
      >
        <p>More about the project.</p>
      </FoldRow>
    ),
  },
  {
    name: "FoldRow[inset]",
    component: "FoldRow",
    root: '[data-slot="fold-row"]',
    render: () => (
      <FoldRow
        title="Website redesign"
        facts={["12 pages"]}
        badges={[{ key: "paid", text: "Paid", tone: "success" }]}
        detailsLabel="Project details"
        details={[{ key: "lead", label: "Lead", value: "Ada" }]}
        isInset
      />
    ),
  },
  {
    name: "FoldRow[summary]",
    component: "FoldRow",
    root: '[data-slot="fold-row"]',
    render: () => (
      <FoldRow summary={<span className="text-ui-medium">Website redesign</span>}>
        <p>Pages, owners and deadlines.</p>
      </FoldRow>
    ),
  },
  {
    name: "FoldRow[actions]",
    component: "FoldRow",
    root: '[data-slot="fold-row-with-actions"]',
    render: () => (
      <div className="w-80">
        <FoldRow
          summary={<span className="text-ui-medium">Website redesign for the spring campaign, with new pages, owners and deadlines</span>}
          status={
            <Status color="green" icon={CircleCheck}>
              Paid
            </Status>
          }
          actions={
            <Button variant="ghost" size="icon-sm" aria-label="Delete">
              <X />
            </Button>
          }
        >
          <p>Pages, owners and deadlines.</p>
        </FoldRow>
      </div>
    ),
  },
  {
    name: "FoldRow[sideLayout=inline]",
    component: "FoldRow",
    root: '[data-gallery-fold-row-inline]',
    render: () => (
      <div data-gallery-fold-row-inline="" className="w-full max-w-lg">
        <FoldRow
          sideLayout="inline"
          title="softure/ai"
          facts={["Watched since 3 March"]}
          badges={[]}
          status={<ResultBadge tone="success">Readable</ResultBadge>}
          actions={
            <Button variant="ghost" size="icon-sm" aria-label="Stop watching">
              <Trash2 />
            </Button>
          }
        >
          <p>Issues and pull requests are read every hour.</p>
        </FoldRow>
      </div>
    ),
  },
  {
    name: "FoldRow[size=touch]",
    component: "FoldRow",
    root: '[data-slot="fold-row"]',
    render: () => (
      <FoldRow title="Website redesign" facts={["12 pages"]} badges={[{ key: "paid", text: "Paid", tone: "success" }]} size="touch">
        <p>Pages, owners and deadlines.</p>
      </FoldRow>
    ),
  },
  {
    name: "MarkPopover",
    component: "MarkPopover",
    root: '[data-slot="mark-popover"]',
    render: () => (
      <MarkPopover color="red" icon={TriangleAlert} count={2} label="2 open warnings, show the list" heading="Open warnings" closeLabel="Close">
        <span role="listitem">Payment overdue</span>
        <span role="listitem">Tickets to buy</span>
      </MarkPopover>
    ),
  },
  {
    name: "MiniProgress",
    component: "MiniProgress",
    root: '[data-slot="mini-progress"]',
    render: () => (
      <div className="flex w-80 flex-col gap-2">
        <MiniProgress value={0} aria-label="Empty" />
        <MiniProgress value={3} label="< 0.01 USD" aria-label="Cost share" />
        <MiniProgress value={50} aria-label="Half" />
        <MiniProgress value={100} aria-label="Full" />
        <MiniProgress value={82} tone="warning" aria-label="Budget used" />
        <div className="w-24">
          <MiniProgress value={37} label="1,234.56 USD of 3,000 USD" aria-label="Cost share" />
        </div>
      </div>
    ),
  },
  {
    name: "PageFrame",
    component: "PageFrame",
    root: "[data-page-frame]",
    render: () => (
      <PageFrame>
        <p className="p-4">A package page.</p>
      </PageFrame>
    ),
  },
  {
    name: "PageHeader",
    component: "PageHeader",
    root: '[data-slot="page-header"]',
    render: () => (
      <PageHeader
        title="Roadmap"
        crumbs={[{ label: "Workspace", href: "#workspace" }, { label: "Roadmap" }]}
        icon={<FileText />}
        description="What ships this quarter."
        actions={<Button size="sm">Share</Button>}
        status="Read 14:02"
      >
        <Status color="green" icon={CircleCheck}>
          On track
        </Status>
      </PageHeader>
    ),
  },
  {
    name: "PageHeader[status]",
    component: "PageHeader",
    root: "[data-gallery-page-header-status]",
    render: () => (
      <div data-gallery-page-header-status="" className="grid gap-6">
        <PageHeader
          title="Repository"
          actions={
            <>
              <Button size="sm" variant="outline">
                History
              </Button>
              <Button size="sm" variant="outline">
                Open the repository
              </Button>
            </>
          }
          status="Read 2 Dec, 14:02"
        />
        <PageHeader title="Reports" status="Updated 2 Dec" />
      </div>
    ),
  },
  {
    name: "PageHeader[actionsPlacement=title-row]",
    component: "PageHeader",
    root: "[data-gallery-page-header-title-row]",
    render: () => (
      <div data-gallery-page-header-title-row="" className="grid gap-6">
        <PageHeader
          title="Invoices waiting for the accountant this month"
          crumbs={[{ label: "Workspace", href: "#workspace" }, { label: "Invoices" }]}
          description="Sent on the first working day of the month."
          actionsPlacement="title-row"
          actions={
            <Button size="sm" variant="ghost">
              History
            </Button>
          }
        />
        <PageHeader
          title="Reports"
          actionsPlacement="title-row"
          actions={
            <Button size="sm" variant="ghost">
              History
            </Button>
          }
        />
      </div>
    ),
  },
  {
    name: "PageHeader[actionsPlacement=title-row-always]",
    component: "PageHeader",
    root: "[data-gallery-page-header-title-row-always]",
    render: () => (
      <div data-gallery-page-header-title-row-always="" className="grid gap-6">
        <PageHeader
          title="Clips"
          actionsPlacement="title-row-always"
          actions={
            <Button size="sm" variant="outline">
              History
            </Button>
          }
        />
      </div>
    ),
  },
  {
    name: "PageLayout",
    component: "PageLayout",
    root: '[data-slot="page-layout"]',
    render: () => (
      <PageLayout header={{ title: "Projects", crumbs: [{ label: "Workspace", href: "#workspace" }, { label: "Projects" }], description: "Everything in progress." }}>
        <Card>
          <CardHeader>
            <CardTitle>Active</CardTitle>
          </CardHeader>
          <CardContent>Three projects ship this month.</CardContent>
        </Card>
      </PageLayout>
    ),
  },
  {
    name: "PropertyList",
    component: "PropertyList",
    root: '[data-slot="property-list"]',
    render: () => (
      <PropertyList
        className="w-96"
        items={[
          { label: "Status", value: <Badge variant="tag" color="green">Done</Badge>, icon: <CircleCheck /> },
          { label: "Due", value: "3 November", icon: <Calendar /> },
        ]}
      />
    ),
  },
  ...(["over", "left", "beside", "list"] as const).map(
    (layout): GalleryCase => ({
      name: `SidePanel[layout=${layout}]`,
      component: "SidePanel",
      root: `[data-slot="side-panel"][data-layout="${layout}"]`,
      render: () => (
        <div className="relative flex h-64 w-full bg-muted">
          <div className="flex-1" />
          <SidePanel id={`panel-${layout}`} heading="Layers" layout={layout} isOpen onClose={() => undefined}>
            <p className="text-ui">Traffic</p>
          </SidePanel>
        </div>
      ),
    }),
  ),
  {
    name: "ResizeHandle",
    component: "ResizeHandle",
    root: '[data-slot="resize-handle"]',
    render: () => (
      <div className="relative flex h-64 w-full bg-muted">
        <SidePanel id="panel-resized" heading="Days" layout="list" isOpen onClose={() => undefined} width={288}>
          <p className="text-ui">Day 1</p>
        </SidePanel>
        <ResizeHandle label="Resize the days" controls="panel-resized" value={288} min={240} max={480} defaultValue={384} onChange={() => undefined} />
        <div className="flex-1" />
      </div>
    ),
  },
  {
    name: "Stats",
    component: "StatsFold",
    root: '[data-slot="stats-fold"]',
    render: () => (
      <StatsFold title="Summary">
          <StatCards
            label="Totals"
            cards={[
              { key: "paid", label: "Paid", value: "1,200", tone: "success" },
              { key: "owed", label: "Owed", value: "300", tone: "danger", hint: "2 invoices", aside: { text: "+5%", tone: "warning" } },
              { key: "plain", label: "Plain", value: "7", aside: { text: "new" } },
            ]}
          />
          <StatPills
            label="Counts"
            pills={[
              { key: "late", label: "Late", value: "1", tone: "danger" },
              { key: "open", label: "Open", value: "4" },
            ]}
          />
      </StatsFold>
    ),
  },
  ...(
    [
      [false, false],
      [true, false],
      [false, true],
    ] as const
  ).map(
    ([isFullWidth, isOneRow]): GalleryCase => ({
      name: `StatCards[isFullWidth=${String(isFullWidth)},isOneRow=${String(isOneRow)}]`,
      component: "StatCards",
      root: '[data-slot="stat-cards"]',
      render: () => (
        <StatCards
          label="Totals"
          isFullWidth={isFullWidth}
          isOneRow={isOneRow}
          cards={[
            { key: "a", label: "Booked", value: "21.5 h", tone: "success", icon: Calendar },
            { key: "b", label: "Left", value: "1.9 h", tone: "muted" },
          ]}
        />
      ),
    }),
  ),
  {
    name: "StatPills",
    component: "StatPills",
    root: '[data-slot="stat-pills"]',
    render: () => <StatPills label="Counts" pills={[{ key: "due", label: "Due", value: "2", tone: "warning" }]} />,
  },
  ...PALETTE.map(
    (color): GalleryCase => ({
      name: `Status[color=${color}]`,
      component: "Status",
      root: '[data-slot="status"]',
      render: () => (
        <Status color={color} icon={CircleCheck}>
          {color}
        </Status>
      ),
    }),
  ),
  ...(["row", "list"] as const).map(
    (layout): GalleryCase => ({
      name: `Steps[layout=${layout}]`,
      component: "Steps",
      root: `[data-slot="steps"][data-layout="${layout}"]`,
      render: () => (
        <Steps
          label="Invoice run"
          layout={layout}
          steps={[
            { key: "period", title: "Period", note: "October", state: "done" },
            { key: "document", title: "Document", note: "Drafting", state: "current", aside: <Badge variant="tag" color="blue">PDF</Badge> },
            { key: "mail", title: "E-mail draft", state: "failed", note: "Mailbox refused" },
            { key: "invoice", title: "Final invoice" },
          ]}
        />
      ),
    }),
  ),
  {
    name: "FileInput",
    component: "FileInput",
    root: '[data-slot="file-input"]',
    render: () => (
      <Field className="w-96 max-w-full">
        <FieldLabel htmlFor="gallery-file-input">Logo</FieldLabel>
        <FileInput id="gallery-file-input" accept="image/svg+xml,image/png" onFilesSelected={() => undefined} />
      </Field>
    ),
  },
  {
    name: "FileInput[fileName]",
    component: "FileInput",
    root: '[data-slot="file-input"]',
    render: () => (
      <Field className="w-96 max-w-full">
        <FieldLabel htmlFor="gallery-file-input-named">Font</FieldLabel>
        <FileInput id="gallery-file-input-named" fileName="brand-font-variable.ttf" onFilesSelected={() => undefined} />
      </Field>
    ),
  },
  {
    name: "FileInput[disabled]",
    component: "FileInput",
    root: '[data-slot="file-input"][data-disabled="true"]',
    render: () => (
      <Field className="w-96 max-w-full">
        <FieldLabel htmlFor="gallery-file-input-disabled">Clips</FieldLabel>
        <FileInput id="gallery-file-input-disabled" multiple disabled onFilesSelected={() => undefined} />
      </Field>
    ),
  },
  {
    name: "FormGrid",
    component: "FormGrid",
    root: '[data-slot="form-grid"]',
    render: () => (
      <FormGrid className="w-[40rem] max-w-full">
        <Field>
          <FieldLabel htmlFor="gallery-form-grid-font">A label long enough to wrap onto a second line in its column</FieldLabel>
          <Select defaultValue="raleway">
            <SelectTrigger id="gallery-form-grid-font" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="raleway">Raleway</SelectItem>
            </SelectContent>
          </Select>
          <FieldDescription>Picked from the uploaded fonts.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="gallery-form-grid-weight">Weight</FieldLabel>
          <Input id="gallery-form-grid-weight" type="number" defaultValue={800} />
          <FieldDescription>From 100 to 900.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="gallery-form-grid-logo">Logo</FieldLabel>
          <FileInput id="gallery-form-grid-logo" onFilesSelected={() => undefined} />
          <FieldDescription>An SVG or a PNG.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="gallery-form-grid-line">Line</FieldLabel>
          <Input id="gallery-form-grid-line" defaultValue="See you next time" />
          <FieldDescription>Up to 60 characters, on the end card.</FieldDescription>
        </Field>
      </FormGrid>
    ),
  },
  {
    name: "UploadField",
    component: "UploadField",
    root: '[data-slot="upload-field"]',
    render: () => (
      <UploadField id="gallery-upload" label="Videos" description="Up to 2 GB each" accept="video/*" multiple onFilesSelected={() => undefined} className="w-96 max-w-full" />
    ),
  },
  {
    name: "UploadField[error]",
    component: "UploadField",
    root: '[data-slot="upload-field"][data-invalid="true"]',
    render: () => <UploadField id="gallery-upload-error" label="Contract" error="Choose a file" onFilesSelected={() => undefined} className="w-96 max-w-full" />,
  },
  {
    name: "UploadList",
    component: "UploadList",
    root: '[data-slot="upload-list"]',
    render: () => (
      <UploadList label="Files" className="w-96 max-w-full">
        <UploadItem item={{ id: "a", name: "notes.pdf", size: 820, state: "queued" }} onRemove={() => undefined} />
        <UploadItem item={{ id: "b", name: "holiday-video.mp4", size: 52_400_000, state: "uploading", progress: 40 }} onPause={() => undefined} onRemove={() => undefined} />
        <UploadItem item={{ id: "c", name: "interview.mov", size: 1_250_000_000, state: "paused", progress: 65 }} onResume={() => undefined} onRemove={() => undefined} />
        <UploadItem item={{ id: "d", name: "contract-signed.pdf", size: 240_000, state: "done" }} onRemove={() => undefined} />
        <UploadItem item={{ id: "e", name: "scan.jpg", size: 3_100_000, state: "failed", error: "The connection dropped." }} onRetry={() => undefined} onRemove={() => undefined} />
      </UploadList>
    ),
  },
  {
    name: "UploadSummary",
    component: "UploadSummary",
    root: '[data-slot="upload-summary"]',
    render: () => (
      <UploadSummary
        className="w-96 max-w-full"
        items={[
          { id: "a", name: "notes.pdf", size: 820_000, state: "done" },
          { id: "b", name: "holiday-video.mp4", size: 52_400_000, state: "uploading", progress: 40 },
          { id: "c", name: "interview.mov", size: 12_500_000, state: "queued" },
          { id: "d", name: "scan.jpg", size: 3_100_000, state: "failed", error: "The connection dropped." },
        ]}
      />
    ),
  },
  {
    name: "VideoPlayer",
    component: "VideoPlayer",
    root: '[data-slot="video-player"]',
    render: () => (
      <VideoPlayer
        src="fictional-draft.mp4"
        label="Draft of a fictional reel"
        className="w-64 max-w-full"
        videoClassName="aspect-[9/16] w-full rounded-md"
        marks={[{ id: "a", seconds: 0, label: "Too long a pause" }]}
        actions={
          <Button type="button" variant="outline" size="icon-touch-compact" aria-label="Add a note">
            <Plus />
          </Button>
        }
      />
    ),
  },
  {
    name: "VoiceRecorder",
    component: "VoiceRecorder",
    root: '[data-slot="voice-recorder"]',
    render: () => (
      <VoiceRecorder prompt="Four in the morning, a quiet fictional airport." onSend={() => Promise.resolve({ ok: true })} className="w-96 max-w-full" />
    ),
  },
  {
    name: "DocumentList",
    component: "DocumentList",
    root: '[data-slot="document-list"]',
    render: () => (
      <DocumentList label="Documents" className="w-96 max-w-full">
        <DocumentRow title="Hotel confirmation.pdf" contentType="application/pdf" size={182_000} isOffline onOpen={() => undefined} />
        <DocumentRow title="Boarding pass.png" contentType="image/png" size={64_000} isOffline onOpen={() => undefined} />
        <DocumentRow title="Ferry ticket.html" contentType="text/html" size={12_400} onOpen={() => undefined} />
      </DocumentList>
    ),
  },
  {
    name: "DocumentViewer",
    component: "DocumentViewer",
    root: '[data-slot="document-viewer"]',
    isIsolated: true,
    render: () => (
      <DocumentViewer open onOpenChange={() => undefined} title="Hotel confirmation.pdf" contentType="application/pdf" source={GALLERY_PDF} loadPdfEngine={() => Promise.resolve(GALLERY_PDF_ENGINE)} />
    ),
  },
  {
    name: "Timeline[fold]",
    component: "Timeline",
    root: '[data-slot="timeline"]',
    render: () => (
      <Timeline
        label="Trip"
        items={[
          {
            key: "hanoi",
            icon: BedDouble,
            color: "green",
            time: "8–9 Dec · 2 nights",
            title: "Hanoi",
            badges: (
              <Status color="green" icon={CircleCheck}>
                Booked
              </Status>
            ),
            fold: { isOpenInitially: true },
            children: <p className="text-small text-muted-foreground">Hotel by the lake, check-in from 14:00.</p>,
          },
          { key: "sapa", icon: TrainFront, color: "blue", time: "10 Dec, 22:00", title: "Train to Sa Pa", fold: {}, children: <p>Car 4, berth 12.</p> },
        ]}
      />
    ),
  },
  ...(["default", "compact"] as const).map(
    (size): GalleryCase => ({
      name: `Timeline[size=${size}]`,
      component: "Timeline",
      root: '[data-slot="timeline"]',
      render: () => (
        <Timeline
          label="Trip"
          items={[
            {
              key: "flight",
              size: "compact",
              icon: Plane,
              color: "green",
              title: "Flight",
              time: "7 Dec, 07:15 → 8 Dec, 04:35",
              description: "Home → Hanoi",
            },
            {
              key: "hanoi",
              size,
              icon: BedDouble,
              color: "green",
              time: "8–9 Dec · 2 nights",
              title: "Hanoi",
              badges: (
                <>
                  <Status color="green" icon={CircleCheck}>
                    Booked
                  </Status>
                  <Badge variant="tag" color="gray">
                    In the plan
                  </Badge>
                </>
              ),
              aside: (
                <Badge variant="tag" color="red">
                  <TriangleAlert />1
                </Badge>
              ),
              onSelect: () => undefined,
              actionLabel: "Show on the map",
            },
            { key: "train", size: "compact", icon: TrainFront, color: "blue", title: "Train", time: "10 Dec, 22:00", description: "Hanoi → Sa Pa" },
            {
              key: "gap",
              size,
              icon: CircleDashed,
              color: "yellow",
              line: "dashed",
              time: "11–12 Dec · 2 nights",
              title: "Sa Pa",
              badges: (
                <Status color="yellow" icon={CircleDashed}>
                  No stay
                </Status>
              ),
            },
          ]}
        />
      ),
    }),
  ),
  {
    name: "TabBar",
    component: "TabBar",
    root: '[data-slot="tab-bar"]',
    render: () => (
      <TabBar
        label="Project views"
        current="pages"
        tabs={[
          { key: "pages", label: "Pages", href: "#pages", icon: <FileText />, count: 12 },
          { key: "files", label: "Files", href: "#files", count: 0 },
          { key: "trash", label: "Trash", href: "#trash" },
        ]}
      />
    ),
  },
  {
    name: "TabBar[status]",
    component: "TabBar",
    root: '[data-slot="tab-bar"]',
    // No tab chosen yet: every tab says whether its project is fine or needs a look.
    render: () => (
      <TabBar
        label="Projects"
        current={null}
        tabs={[
          { key: "site", label: "Site", href: "#site", status: { tone: "success", label: "all current" } },
          { key: "shop", label: "Shop", href: "#shop", count: 2, status: { tone: "warning", label: "2 updates waiting" } },
          { key: "api", label: "API", href: "#api", status: { tone: "danger", label: "build failing" } },
          { key: "docs", label: "Docs", href: "#docs", status: { tone: "neutral", label: "not checked yet" } },
        ]}
      />
    ),
  },
  {
    name: "TabBar[level=sub]",
    component: "TabBar",
    root: '[data-slot="tab-bar"][data-level="sub"]',
    // A strip of groups, then the chosen group's members under it.
    render: () => (
      <div className="flex flex-col gap-1">
        <TabBar
          label="Groups"
          current="clients"
          tabs={[
            { key: "own", label: "Own", href: "#own", status: { tone: "success", label: "all current" } },
            { key: "clients", label: "Clients", href: "#clients", status: { tone: "warning", label: "needs a look" } },
          ]}
        />
        <TabBar
          label="Clients"
          level="sub"
          current="shop"
          tabs={[
            { key: "shop", label: "Shop", href: "#shop", status: { tone: "warning", label: "2 updates waiting" } },
            { key: "blog", label: "Blog", href: "#blog", status: { tone: "success", label: "all current" } },
          ]}
        />
      </div>
    ),
  },
  {
    name: "UpdatePrompt",
    component: "UpdatePrompt",
    root: '[data-slot="update-prompt"]',
    // Fixed to the bottom of the screen, so it is drawn on a page of its own.
    isIsolated: true,
    render: () => (
      <UpdatePrompt
        open
        title="A new version is ready"
        description="Reload to use it. Anything you have not saved on this page will be lost."
        reload="Reload"
        onReload={() => undefined}
      />
    ),
  },
  {
    name: "PullToRefresh",
    component: "PullToRefresh",
    // The root is a zero-height strip along the top edge; the chip inside it is what shows.
    root: '[data-slot="pull-to-refresh-chip"]',
    // Fixed to the top of the screen, so it is drawn on a page of its own.
    isIsolated: true,
    render: () => <PullToRefresh phase="pulling" distance={48} thresholdPx={72} {...PULL_COPY} />,
  },
  {
    name: "PullToRefresh[ready]",
    component: "PullToRefresh",
    root: '[data-slot="pull-to-refresh-chip"]',
    isIsolated: true,
    render: () => <PullToRefresh phase="ready" distance={96} thresholdPx={72} {...PULL_COPY} />,
  },
  {
    name: "PullToRefresh[refreshing]",
    component: "PullToRefresh",
    root: '[data-slot="pull-to-refresh-chip"]',
    isIsolated: true,
    render: () => <PullToRefresh phase="refreshing" distance={72} thresholdPx={72} {...PULL_COPY} />,
  },
  {
    name: "InstallBar",
    component: "InstallBar",
    root: '[data-slot="install-bar"]',
    // Fixed to the bottom of the screen, so it is drawn on a page of its own.
    isIsolated: true,
    render: () => <InstallBar offer="browser_prompt" {...INSTALL_COPY} onInstall={() => undefined} onClose={() => undefined} />,
  },
  {
    name: "InstallBar[ios_steps]",
    component: "InstallBar",
    root: '[data-slot="install-bar"]',
    isIsolated: true,
    render: () => <InstallBar offer="ios_steps" {...INSTALL_COPY} onInstall={() => undefined} onClose={() => undefined} />,
  },
  {
    name: "LaunchScreen",
    component: "LaunchScreen",
    root: '[data-slot="launch-screen"]',
    // Full screen, so it is drawn on a page of its own.
    isIsolated: true,
    render: () => <LaunchScreen name="Fire" iconSrc={LAUNCH_ICON} label="Loading" />,
  },
  {
    name: "TopLoadingBar",
    component: "TopLoadingBar",
    root: '[data-slot="top-loading-bar"]',
    // Fixed to the top edge, so it is drawn on a page of its own.
    isIsolated: true,
    render: () => <TopLoadingBar label="Loading" value={40} />,
  },
  {
    name: "RouteLoading",
    component: "RouteLoading",
    root: '[data-slot="route-loading"]',
    // The launch screen on a phone, the top bar (sliding, so its first frame is empty) on a desktop.
    isIsolated: true,
    render: () => <RouteLoading name="Fire" iconSrc={LAUNCH_ICON} label="Loading" />,
  },
];

export const GALLERY_CASES: readonly GalleryCase[] = [...UI_CASES, ...NOTION_CASES];
