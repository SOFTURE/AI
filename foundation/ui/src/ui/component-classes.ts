// Component classes (issue 2044): a component renders one short class per part of its look (`sft-button
// sft-button-md sft-button-primary`) instead of its whole list of utilities, which on a list page with a few hundred
// buttons was most of the markup. The utilities below stay the source: `scripts/build-css.mjs` compiles each entry
// into `:where(.<class>) { @apply <utilities>; }` in `styles.css`. `:where()` keeps a rule one class below any
// utility, so a utility passed as a slot class (Modal's close, `sft:-mr-1.5`) still wins, as it did on the element.
// Order matters: a later rule wins a tie, so a modifier comes after the base it changes.
// Server-safe and free of React: the build script imports the compiled module.

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "ink" | "ink-outline";
export type ButtonSize = "sm" | "md" | "lg";
export type IconButtonTone = "neutral" | "danger";
export type IconButtonSize = "sm" | "md" | "lg";

// Height comes from one fixed `h-*` per size, never from vertical padding, so a button, a field and
// a select in one row line up whatever the font. Icons are sized by the button (`[&>svg]`).
// No preflight is assumed (the app may not use Tailwind): every button sets its own box, margin,
// border and background, and links lose their underline.
const BUTTON_BASE =
  "sft:m-0 sft:box-border sft:inline-flex sft:shrink-0 sft:cursor-pointer sft:no-underline sft:select-none sft:items-center sft:justify-center sft:font-sans sft:whitespace-nowrap sft:transition sft:duration-(--sft-duration-fast) sft:ease-(--sft-ease-out) sft:active:scale-97 sft:focus-visible:outline-2 sft:focus-visible:outline-offset-2 sft:focus-visible:outline-focus sft:disabled:cursor-not-allowed sft:disabled:opacity-50 sft:disabled:active:scale-100 sft:aria-busy:cursor-progress sft:[&>svg]:shrink-0";

const BUTTON_SIZE: Readonly<Record<ButtonSize, string>> = {
  sm: "sft:h-8 sft:gap-1.5 sft:rounded-control sft:px-3 sft:text-xs sft:[&>svg]:size-3.5",
  md: "sft:h-10 sft:gap-2 sft:rounded-control sft:px-4 sft:text-sm sft:[&>svg]:size-4",
  lg: "sft:h-12 sft:gap-2.5 sft:rounded-card sft:px-6 sft:text-base sft:[&>svg]:size-4.5",
};

// `primary` is the one main action of a screen; `secondary` an equal but not main one (Back, Cancel); `ghost` a side
// action in a row; `danger` delete and revoke; `ink` and `ink-outline` a neutral solid and outline in the text colour.
const BUTTON_VARIANT: Readonly<Record<ButtonVariant, string>> = {
  primary: "sft:border sft:border-transparent sft:bg-accent-fill sft:font-semibold sft:text-on-accent sft:not-disabled:hover:bg-accent-fill-hover",
  secondary:
    "sft:border sft:border-border-strong sft:bg-transparent sft:font-medium sft:text-foreground sft:not-disabled:hover:border-foreground sft:not-disabled:hover:bg-foreground/5",
  ghost:
    "sft:border sft:border-transparent sft:bg-transparent sft:font-medium sft:text-muted sft:not-disabled:hover:bg-foreground/5 sft:not-disabled:hover:text-foreground",
  danger:
    "sft:border sft:border-danger/40 sft:bg-danger/10 sft:font-medium sft:text-danger sft:not-disabled:hover:border-danger sft:not-disabled:hover:bg-danger sft:not-disabled:hover:text-background",
  ink: "sft:border sft:border-transparent sft:bg-foreground sft:font-semibold sft:text-background sft:not-disabled:hover:bg-foreground/85",
  "ink-outline":
    "sft:border sft:border-foreground/45 sft:bg-transparent sft:font-medium sft:text-foreground sft:not-disabled:hover:border-foreground sft:not-disabled:hover:bg-foreground/5",
};

// The plain border is part of the base; `bordered` comes after it and gives it a colour.
const ICON_BUTTON_BASE =
  "sft:m-0 sft:box-border sft:inline-flex sft:shrink-0 sft:cursor-pointer sft:bg-transparent sft:p-0 sft:items-center sft:justify-center sft:border sft:border-transparent sft:transition sft:duration-(--sft-duration-fast) sft:ease-(--sft-ease-out) sft:active:scale-94 sft:focus-visible:outline-2 sft:focus-visible:outline-offset-2 sft:focus-visible:outline-focus sft:disabled:cursor-not-allowed sft:disabled:opacity-50";

// A toggle (`aria-pressed="true"`) looks like a chosen segment: the accent fill plus an inset ring, a cue that does
// not rely on colour. The hover classes repeat the fill, since `not-disabled:hover:` outranks a lone attribute.
const ICON_BUTTON_PRESSED =
  "sft:aria-pressed:bg-accent-fill sft:aria-pressed:text-on-accent sft:aria-pressed:ring-1 sft:aria-pressed:ring-inset sft:aria-pressed:ring-foreground sft:aria-pressed:not-disabled:hover:bg-accent-fill-hover sft:aria-pressed:not-disabled:hover:text-on-accent";

// sm and md share the 32 px target: sm is a row action with a smaller glyph, md stands alone.
const ICON_BUTTON_SIZE: Readonly<Record<IconButtonSize, string>> = {
  sm: "sft:size-8 sft:rounded-control sft:[&>svg]:size-3.5",
  md: "sft:size-8 sft:rounded-control sft:[&>svg]:size-4",
  lg: "sft:size-11 sft:rounded-control sft:[&>svg]:size-5",
};

const ICON_BUTTON_TONE: Readonly<Record<IconButtonTone, string>> = {
  neutral: "sft:text-muted sft:not-disabled:hover:bg-surface-raised sft:not-disabled:hover:text-foreground",
  danger: "sft:text-muted sft:not-disabled:hover:bg-danger/10 sft:not-disabled:hover:text-danger",
};

const ICON_BUTTON_BORDERED = "sft:border-border-strong sft:not-disabled:hover:border-foreground";

/** The full-width and wrapping looks stay utilities: rare, and a utility outranks the `:where()` base. */
export const BUTTON_WIDTH_FULL = "sft:w-full";
export const BUTTON_WRAP = "sft:max-w-full sft:whitespace-normal sft:text-center";

/** The component classes of a button (`Button`, `ButtonLink`, `ButtonAnchor`). */
export const BUTTON_CLASS = {
  root: "sft-button",
  size: { sm: "sft-button-sm", md: "sft-button-md", lg: "sft-button-lg" },
  variant: {
    primary: "sft-button-primary",
    secondary: "sft-button-secondary",
    ghost: "sft-button-ghost",
    danger: "sft-button-danger",
    ink: "sft-button-ink",
    "ink-outline": "sft-button-ink-outline",
  },
} as const satisfies { root: string; size: Record<ButtonSize, string>; variant: Record<ButtonVariant, string> };

/** The component classes of an `IconButton`. */
export const ICON_BUTTON_CLASS = {
  root: "sft-icon-button",
  size: { sm: "sft-icon-button-sm", md: "sft-icon-button-md", lg: "sft-icon-button-lg" },
  tone: { neutral: "sft-icon-button-neutral", danger: "sft-icon-button-danger" },
  bordered: "sft-icon-button-bordered",
} as const satisfies { root: string; size: Record<IconButtonSize, string>; tone: Record<IconButtonTone, string>; bordered: string };

/** Every component class with the utilities its rule applies, in cascade order (a later rule wins a tie). */
export const COMPONENT_RULES: readonly (readonly [className: string, utilities: string])[] = [
  [BUTTON_CLASS.root, BUTTON_BASE],
  ...pairUp(BUTTON_CLASS.size, BUTTON_SIZE),
  ...pairUp(BUTTON_CLASS.variant, BUTTON_VARIANT),
  [ICON_BUTTON_CLASS.root, `${ICON_BUTTON_BASE} ${ICON_BUTTON_PRESSED}`],
  ...pairUp(ICON_BUTTON_CLASS.size, ICON_BUTTON_SIZE),
  ...pairUp(ICON_BUTTON_CLASS.tone, ICON_BUTTON_TONE),
  [ICON_BUTTON_CLASS.bordered, ICON_BUTTON_BORDERED],
];

/** `[className, utilities]` for each key of two records with the same keys. */
function pairUp<Key extends string>(classes: Readonly<Record<Key, string>>, utilities: Readonly<Record<Key, string>>): (readonly [string, string])[] {
  return (Object.keys(classes) as Key[]).map((key) => [classes[key], utilities[key]] as const);
}
