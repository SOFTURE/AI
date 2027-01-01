// Component classes (issue 2176): a `Badge`, `Status`, `Button` and `SortableItem` render a few short classes
// (`notion-badge notion-badge-ghost notion-status text-green`) instead of their whole utility lists, which on a list screen of
// a few dozen rows were a third of the markup. The utilities below stay the source of the look: the theme carries them
// as `componentClasses`, which `theme.css` writes as `:where(.<class>) { @apply <utilities>; }` in the utilities
// layer (theme-kit README, "Component classes"), so the app's Tailwind builds each rule once. `:where()` keeps every
// rule one class weaker than the utility it replaces, so a `className` utility still wins, as tailwind-merge made it.
// Order matters: a later rule wins a tie, so a variant comes after its base and a size or colour after the variant,
// as cva and tailwind-merge merged them. Server-safe and free of React: `tokens.ts` imports it.

export type BadgeVariant = "default" | "secondary" | "destructive" | "outline" | "ghost" | "link" | "tag";
export type BadgeColor = "default" | "gray" | "brown" | "orange" | "yellow" | "green" | "blue" | "purple" | "pink" | "red";
export type ButtonVariant = "default" | "destructive" | "outline" | "secondary" | "ghost" | "link" | "floating";
export type ButtonSize = "default" | "xs" | "sm" | "lg" | "icon" | "icon-xs" | "icon-sm" | "icon-lg" | "touch" | "icon-touch" | "touch-compact" | "icon-touch-compact";

const BADGE_BASE =
  "inline-flex w-fit max-w-full shrink-0 items-center justify-center-safe gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3";

const BADGE_VARIANT: Readonly<Record<BadgeVariant, string>> = {
  default: "bg-primary text-primary-foreground [a&]:hover:bg-primary-hover",
  secondary: "bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90",
  destructive:
    "bg-destructive text-destructive-foreground focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40 [a&]:hover:bg-destructive/90 dark:[a&]:hover:bg-destructive/50",
  outline: "border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
  ghost: "[a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
  link: "text-link underline-offset-4 [a&]:hover:underline",
  tag: "h-5 rounded-xs px-1.5 py-0 text-sm font-normal",
};

// A palette colour: every variant but destructive, which keeps its own fill and text (the badge's compound variants).
const BADGE_COLOR: Readonly<Record<BadgeColor, string>> = {
  default: "bg-default-tag text-default-tag-foreground",
  gray: "bg-gray-tag text-gray-tag-foreground",
  brown: "bg-brown-tag text-brown-tag-foreground",
  orange: "bg-orange-tag text-orange-tag-foreground",
  yellow: "bg-yellow-tag text-yellow-tag-foreground",
  green: "bg-green-tag text-green-tag-foreground",
  blue: "bg-blue-tag text-blue-tag-foreground",
  purple: "bg-purple-tag text-purple-tag-foreground",
  pink: "bg-pink-tag text-pink-tag-foreground",
  red: "bg-red-tag text-red-tag-foreground",
};

// A badge that grows in height and wraps its words instead of clipping them: one line keeps the tag's 20 px, a long
// word breaks inside the badge, and wrapped lines start at the left edge.
const BADGE_WRAP = "h-auto min-h-5 whitespace-normal wrap-anywhere text-start";

// A status is a ghost badge with a line icon and a word in a palette colour; this rule comes after the badge's, so its
// gap, padding, text size and icon size replace the badge's.
const STATUS = "gap-1.5 px-0 text-sm font-normal [&>svg]:size-4 [&>svg]:shrink-0";

const BUTTON_BASE =
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

const BUTTON_VARIANT: Readonly<Record<ButtonVariant, string>> = {
  default: "bg-primary text-primary-foreground hover:bg-primary-hover",
  destructive:
    "bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:hover:bg-destructive/50 dark:focus-visible:ring-destructive/40",
  outline:
    "border border-border bg-background hover:bg-linear-to-r hover:from-accent hover:to-accent hover:text-accent-foreground",
  secondary: "bg-secondary text-secondary-foreground hover:bg-accent-strong",
  ghost: "text-muted-foreground hover:bg-accent hover:text-foreground",
  link: "text-link underline-offset-4 hover:underline",
  floating:
    "bg-background text-foreground shadow-menu hover:bg-linear-to-r hover:from-accent hover:to-accent aria-expanded:bg-linear-to-r aria-expanded:from-accent-strong aria-expanded:to-accent-strong disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none",
};

const BUTTON_SIZE: Readonly<Record<ButtonSize, string>> = {
  default: "h-7 px-2.5 has-[>svg:first-child]:pl-2 has-[>svg:last-child]:pr-2",
  xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
  // `text-[13px]` sets only the size; the line height stays the inherited one, as it was when tailwind-merge dropped the
  // base's `text-sm` (which carries its own line height).
  sm: "h-6 gap-1 rounded-md px-2 text-[13px] [line-height:inherit] has-[>svg:first-child]:pl-1.5 has-[>svg:last-child]:pr-1.5",
  lg: "h-8 rounded-md px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5",
  icon: "size-7",
  "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
  "icon-sm": "size-6",
  "icon-lg": "size-8",
  touch: "h-touch-target px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5",
  "icon-touch": "size-touch-target",
  "touch-compact":
    "h-touch-target px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5 md:h-7 md:px-2.5 md:has-[>svg:first-child]:pl-2 md:has-[>svg:last-child]:pr-2",
  "icon-touch-compact": "size-touch-target md:size-7",
};

// The lifted row floats on `accent-strong` with `shadow-menu`, above its siblings; `data-dragging` marks it. The
// `group/sortable-item` marker stays on the element: Tailwind's group variants select on that class.
const SORTABLE_ITEM =
  "rounded-md bg-background outline-none touch-manipulation select-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring data-[dragging]:relative data-[dragging]:z-10 data-[dragging]:bg-accent-strong data-[dragging]:shadow-menu";

function mapClasses<K extends string>(prefix: string, names: readonly K[]): Readonly<Record<K, string>> {
  return Object.fromEntries(names.map((name) => [name, `${prefix}${name}`])) as Record<K, string>;
}

function listKeys<K extends string>(record: Readonly<Record<K, string>>): K[] {
  return Object.keys(record) as K[];
}

/** The component classes of a `Badge` (`badgeVariants`). */
export const BADGE_CLASS = {
  root: "notion-badge",
  variant: mapClasses("notion-badge-", listKeys(BADGE_VARIANT)),
  color: mapClasses("notion-badge-color-", listKeys(BADGE_COLOR)),
  wrap: "notion-badge-wrap",
} as const;

/** The component class of a `Status`, on top of a ghost badge's. */
export const STATUS_CLASS = "notion-status";

/** The component classes of a `Button` (`buttonVariants`). A size and a variant are both called `default`. */
export const BUTTON_CLASS = {
  root: "notion-btn",
  variant: mapClasses("notion-btn-", listKeys(BUTTON_VARIANT)),
  size: mapClasses("notion-btn-size-", listKeys(BUTTON_SIZE)),
} as const;

/** The component class of a `SortableItem`. */
export const SORTABLE_ITEM_CLASS = "notion-sortable-item";

function pairRules<K extends string>(classes: Readonly<Record<K, string>>, utilities: Readonly<Record<K, string>>): [string, string][] {
  return listKeys(utilities).map((name) => [classes[name], utilities[name]]);
}

/** Every component class with the utilities its rule applies, in cascade order: the theme's `componentClasses`. */
export const COMPONENT_CLASSES: readonly (readonly [className: string, utilities: string])[] = [
  [BADGE_CLASS.root, BADGE_BASE],
  ...pairRules(BADGE_CLASS.variant, BADGE_VARIANT),
  ...pairRules(BADGE_CLASS.color, BADGE_COLOR),
  [BADGE_CLASS.wrap, BADGE_WRAP],
  [STATUS_CLASS, STATUS],
  [BUTTON_CLASS.root, BUTTON_BASE],
  ...pairRules(BUTTON_CLASS.variant, BUTTON_VARIANT),
  ...pairRules(BUTTON_CLASS.size, BUTTON_SIZE),
  [SORTABLE_ITEM_CLASS, SORTABLE_ITEM],
];
