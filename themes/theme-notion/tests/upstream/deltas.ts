import type { UiDelta } from "./guard.js";

/**
 * The package's intended differences from the pinned shadcn new-york v4 sources (`source.json`), per file in `src/ui`
 * and in file order. A change to a ui file that is not listed here fails `tests/upstream.test.ts`: list it with its
 * reason in the same change, so review sees the delta from upstream, not only the new class string.
 */
export const UI_DELTAS: Readonly<Record<string, readonly UiDelta[]>> = {
  "accordion": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "focus: `ring-2 ring-ring` instead of `ring-[3px] ring-ring/50`",
      upstream: "          \"flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium transition-all outline-none hover:underline focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&[data-state=open]>svg]:rotate-180\",",
      ours: "          \"flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium transition-all outline-none hover:underline focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&[data-state=open]>svg]:rotate-180\",",
    },
    {
      reason: "accordion: the touch size at the `touch-target` token, 44 px (#880)",
      upstream: "  ...props\n}: React.ComponentProps<typeof AccordionPrimitive.Trigger>) {",
      ours: "  size = \"default\",\n  ...props\n}: React.ComponentProps<typeof AccordionPrimitive.Trigger> & {\n  size?: \"default\" | \"touch\"\n}) {",
    },
    {
      reason: "accordion: the touch size at the `touch-target` token, 44 px (#880)",
      upstream: "          \"flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium transition-all outline-none hover:underline focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&[data-state=open]>svg]:rotate-180\",\n          className",
      ours: "          \"flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium transition-all outline-none hover:underline focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&[data-state=open]>svg]:rotate-180\",\n          size === \"touch\" && \"min-h-touch-target\",\n          className",
    },
  ],
  "alert-dialog": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { BackLayerScope, useCloseOnBack, useWindowOpenState } from \"../lib/use-close-on-back.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { Button } from \"@/registry/new-york-v4/ui/button\"",
      ours: "import { Button } from \"./button.js\"",
    },
    {
      reason: "overlay: the `overlay` token instead of `bg-black/50`; it leaves with its content (the content's exit duration), else a dialog reopened while its content fades out portals the overlay above it",
      upstream: "        \"fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0\",",
      ours: "        \"fixed inset-0 z-50 bg-overlay duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0\",",
    },
    {
      reason: "dialog: radius 10 and `shadow-dialog`, no border, a raised surface on `popover` so it stands out from the dimmed page in the dark theme (#1310)",
      upstream: "          \"group/alert-dialog-content fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg duration-200 data-[size=sm]:max-w-xs data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[size=default]:sm:max-w-lg\",",
      ours: "          \"group/alert-dialog-content fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-xl bg-popover p-6 text-popover-foreground shadow-dialog duration-200 data-[size=sm]:max-w-xs data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[size=default]:sm:max-w-lg\",",
    },
    {
      reason: "alert-dialog: `AlertDialogBody` scrolls a long confirmation while the header and footer stay in view, the content capped at the viewport's gutter (#1628)",
      upstream: "          \"group/alert-dialog-content fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-xl bg-popover p-6 text-popover-foreground shadow-dialog duration-200 data-[size=sm]:max-w-xs data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[size=default]:sm:max-w-lg\",\n          className",
      ours: "          \"group/alert-dialog-content fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-xl bg-popover p-6 text-popover-foreground shadow-dialog duration-200 data-[size=sm]:max-w-xs data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[size=default]:sm:max-w-lg\",\n          // With an `AlertDialogBody`: capped at the viewport's gutter, a column whose body scrolls between the header and footer.\n          \"has-data-[slot=alert-dialog-body]:flex has-data-[slot=alert-dialog-body]:max-h-[calc(100dvh-2rem)] has-data-[slot=alert-dialog-body]:flex-col\",\n          className",
    },
    {
      reason: "alert-dialog: `AlertDialogBody` scrolls a long confirmation while the header and footer stay in view, the content capped at the viewport's gutter (#1628)",
      upstream: "        \"grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-6 sm:group-data-[size=default]/alert-dialog-content:place-items-start sm:group-data-[size=default]/alert-dialog-content:text-left sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]\",",
      ours: "        \"grid shrink-0 grid-rows-[auto_1fr] place-items-center gap-1.5 text-center has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-6 sm:group-data-[size=default]/alert-dialog-content:place-items-start sm:group-data-[size=default]/alert-dialog-content:text-left sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]\",",
    },
    {
      reason: "alert-dialog: `AlertDialogBody` scrolls a long confirmation while the header and footer stay in view, the content capped at the viewport's gutter (#1628)",
      upstream: "function AlertDialogFooter(",
      ours: "/** The alert's long content (a list of items, results per item): it scrolls while the header and the footer stay in view. */\nfunction AlertDialogBody({\n  className,\n  ...props\n}: React.ComponentProps<\"div\">) {\n  return (\n    <div\n      data-slot=\"alert-dialog-body\"\n      className={cn(\n        \"-mx-6 -my-1 min-h-0 flex-1 overflow-y-auto px-6 py-1\",\n        className\n      )}\n      {...props}\n    />\n  )\n}\n\nfunction AlertDialogFooter(",
    },
    {
      reason: "alert-dialog: `AlertDialogBody` scrolls a long confirmation while the header and footer stay in view, the content capped at the viewport's gutter (#1628)",
      upstream: "        \"flex flex-col-reverse gap-2 group-data-[size=sm]/alert-dialog-content:grid group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end\",",
      ours: "        \"flex shrink-0 flex-col-reverse gap-2 group-data-[size=sm]/alert-dialog-content:grid group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end\",",
    },
    {
      reason: "alert-dialog: `AlertDialogBody` scrolls a long confirmation while the header and footer stay in view, the content capped at the viewport's gutter (#1628)",
      upstream: "  AlertDialogAction,\n  AlertDialogCancel,",
      ours: "  AlertDialogAction,\n  AlertDialogBody,\n  AlertDialogCancel,",
    },
    {
      reason: "back: the root holds its open state and gives the window a history entry, so the back gesture closes it first (#2032)",
      upstream: "function AlertDialog({\n  ...props\n}: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {\n  return <AlertDialogPrimitive.Root data-slot=\"alert-dialog\" {...props} />\n}",
      ours: "function AlertDialog({\n  open,\n  defaultOpen,\n  onOpenChange,\n  closeOnBack = true,\n  ...props\n}: React.ComponentProps<typeof AlertDialogPrimitive.Root> & {\n  // The back gesture or button closes this window (the top one first) instead of leaving the page, and closing it\n  // another way leaves no extra back step. `false` for a window whose app keeps its own history entry.\n  closeOnBack?: boolean\n}) {\n  const [isOpen, setOpen] = useWindowOpenState({ open, defaultOpen, onOpenChange })\n  useCloseOnBack(isOpen, () => setOpen(false), closeOnBack)\n  return (\n    <BackLayerScope>\n      <AlertDialogPrimitive.Root data-slot=\"alert-dialog\" open={isOpen} onOpenChange={setOpen} {...props} />\n    </BackLayerScope>\n  )\n}"
    },
  ],
  "alert": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "alert: palette colour variants (a Notion callout); the destructive description in full `destructive` (WCAG AA contrast)",
      upstream: "          \"bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 [&>svg]:text-current\",",
      ours: "          \"bg-card text-destructive *:data-[slot=alert-description]:text-destructive [&>svg]:text-current\",\n        gray: \"border-transparent bg-gray-bg text-foreground [&>svg]:text-gray *:data-[slot=alert-description]:text-foreground\",\n        brown: \"border-transparent bg-brown-bg text-foreground [&>svg]:text-brown *:data-[slot=alert-description]:text-foreground\",\n        orange: \"border-transparent bg-orange-bg text-foreground [&>svg]:text-orange *:data-[slot=alert-description]:text-foreground\",\n        yellow: \"border-transparent bg-yellow-bg text-foreground [&>svg]:text-yellow *:data-[slot=alert-description]:text-foreground\",\n        green: \"border-transparent bg-green-bg text-foreground [&>svg]:text-green *:data-[slot=alert-description]:text-foreground\",\n        blue: \"border-transparent bg-blue-bg text-foreground [&>svg]:text-blue *:data-[slot=alert-description]:text-foreground\",\n        purple: \"border-transparent bg-purple-bg text-foreground [&>svg]:text-purple *:data-[slot=alert-description]:text-foreground\",\n        pink: \"border-transparent bg-pink-bg text-foreground [&>svg]:text-pink *:data-[slot=alert-description]:text-foreground\",\n        red: \"border-transparent bg-red-bg text-foreground [&>svg]:text-red *:data-[slot=alert-description]:text-foreground\",",
    },
  ],
  "avatar": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
  ],
  "badge": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js`; the palette tag classes and the variants a colour applies to",
      upstream: "import { Slot } from \"radix-ui\"\n",
      ours: "import { Slot } from \"radix-ui\"\n\nconst TAG_COLORS = {\n  default: \"bg-default-tag text-default-tag-foreground\",\n  gray: \"bg-gray-tag text-gray-tag-foreground\",\n  brown: \"bg-brown-tag text-brown-tag-foreground\",\n  orange: \"bg-orange-tag text-orange-tag-foreground\",\n  yellow: \"bg-yellow-tag text-yellow-tag-foreground\",\n  green: \"bg-green-tag text-green-tag-foreground\",\n  blue: \"bg-blue-tag text-blue-tag-foreground\",\n  purple: \"bg-purple-tag text-purple-tag-foreground\",\n  pink: \"bg-pink-tag text-pink-tag-foreground\",\n  red: \"bg-red-tag text-red-tag-foreground\",\n}\n\n// Every variant a palette colour applies to: all but destructive.\nconst COLORED_VARIANTS = [\"default\", \"secondary\", \"outline\", \"ghost\", \"link\", \"tag\"] as const\n\n// A badge that grows in height and wraps its words instead of clipping them: one line keeps the tag's 20 px, a long\n// word breaks inside the badge, and wrapped lines start at the left edge.\nconst BADGE_WRAP_CLASSES = \"h-auto min-h-5 whitespace-normal wrap-anywhere text-start\"\n",
    },
    {
      reason: "focus: `ring-2 ring-ring` instead of `ring-[3px] ring-ring/50`; `max-w-full` and `justify-center-safe`, so a badge never leaves its container and a cut text keeps its start (#864)",
      upstream: "  \"inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3\",",
      ours: "  \"inline-flex w-fit max-w-full shrink-0 items-center justify-center-safe gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3\",",
    },
    {
      reason: "badge: default hovers on `primary-hover` (WCAG AA contrast)",
      upstream: "        default: \"bg-primary text-primary-foreground [a&]:hover:bg-primary/90\",",
      ours: "        default: \"bg-primary text-primary-foreground [a&]:hover:bg-primary-hover\",",
    },
    {
      reason: "badge: `destructive-foreground` text (the theme clears Tailwind's `white`), dark hover `destructive/50` like Button",
      upstream: "          \"bg-destructive text-white focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40 [a&]:hover:bg-destructive/90\",",
      ours: "          \"bg-destructive text-destructive-foreground focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40 [a&]:hover:bg-destructive/90 dark:[a&]:hover:bg-destructive/50\",",
    },
    {
      reason: "badge: links in `text-link` (WCAG AA contrast); the `tag` variant (20 px, radius 3); `color` values live in compound variants",
      upstream: "        link: \"text-primary underline-offset-4 [a&]:hover:underline\",",
      ours: "        link: \"text-link underline-offset-4 [a&]:hover:underline\",\n        tag: \"h-5 rounded-xs px-1.5 py-0 text-sm font-normal\",\n      },\n      color: {\n        none: \"\",\n        default: \"\",\n        gray: \"\",\n        brown: \"\",\n        orange: \"\",\n        yellow: \"\",\n        green: \"\",\n        blue: \"\",\n        purple: \"\",\n        pink: \"\",\n        red: \"\",",
    },
    {
      reason: "badge: a palette colour applies to every variant but destructive, which keeps its own fill and text (WCAG AA contrast)",
      upstream: "      },\n    },",
      ours: "      },\n    },\n    // A destructive badge keeps its own fill and text whatever its colour.\n    compoundVariants: Object.entries(TAG_COLORS).map(([color, className]) => ({\n      variant: [...COLORED_VARIANTS],\n      color: color as keyof typeof TAG_COLORS,\n      className,\n    })),",
    },
    {
      reason: "badge: `color` defaults to none",
      upstream: "      variant: \"default\",",
      ours: "      variant: \"default\",\n      color: \"none\",",
    },
    {
      reason: "badge: the `color` prop and the `wrap` prop (#1609)",
      upstream: "  variant = \"default\",",
      ours: "  variant = \"default\",\n  color,\n  wrap = false,",
    },
    {
      reason: "badge: `color` is the variant, not the HTML attribute; `wrap` wraps the text on more lines (#1609)",
      upstream: "}: React.ComponentProps<\"span\"> &\n  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {",
      ours: "}: Omit<React.ComponentProps<\"span\">, \"color\"> &\n  VariantProps<typeof badgeVariants> & {\n    asChild?: boolean\n    /** Wrap the text on more lines in a narrow container instead of clipping it on one line. */\n    wrap?: boolean\n  }) {",
    },
    {
      reason: "badge: names its palette colour in `data-color`, as Status does (#1482)",
      upstream: "      data-variant={variant}\n",
      ours: "      data-variant={variant}\n      data-color={color === \"none\" ? undefined : (color ?? undefined)}\n      data-wrap={wrap || undefined}\n",
    },
    {
      reason: "badge: the `color` prop reaches the variants; `wrap` adds the wrapping classes before the caller's (#1609)",
      upstream: "      className={cn(badgeVariants({ variant }), className)}",
      ours: "      className={cn(badgeVariants({ variant, color }), wrap && BADGE_WRAP_CLASSES, className)}",
    },
    {
      reason: "badge: the look lives in the theme's component classes (`src/component-classes.ts`); the badge renders a few short classes, not the whole utility list, per use (issue 2176)",
      upstream: "import { cva, type VariantProps } from \"class-variance-authority\"",
      ours: "import { cva, type VariantProps } from \"class-variance-authority\"\nimport { BADGE_CLASS, type BadgeColor } from \"../component-classes.js\"",
    },
    {
      reason: "badge: the look lives in the theme's component classes (`src/component-classes.ts`); the badge renders a few short classes, not the whole utility list, per use (issue 2176)",
      upstream: "const TAG_COLORS = {\n  default: \"bg-default-tag text-default-tag-foreground\",\n  gray: \"bg-gray-tag text-gray-tag-foreground\",\n  brown: \"bg-brown-tag text-brown-tag-foreground\",\n  orange: \"bg-orange-tag text-orange-tag-foreground\",\n  yellow: \"bg-yellow-tag text-yellow-tag-foreground\",\n  green: \"bg-green-tag text-green-tag-foreground\",\n  blue: \"bg-blue-tag text-blue-tag-foreground\",\n  purple: \"bg-purple-tag text-purple-tag-foreground\",\n  pink: \"bg-pink-tag text-pink-tag-foreground\",\n  red: \"bg-red-tag text-red-tag-foreground\",\n}",
      ours: "// The look lives in the theme's component classes (`component-classes.ts`): a badge renders a few short classes.\nconst COLORS = Object.keys(BADGE_CLASS.color) as BadgeColor[]",
    },
    {
      reason: "badge: the look lives in the theme's component classes (`src/component-classes.ts`); the badge renders a few short classes, not the whole utility list, per use (issue 2176)",
      upstream: "// A badge that grows in height and wraps its words instead of clipping them: one line keeps the tag's 20 px, a long\n// word breaks inside the badge, and wrapped lines start at the left edge.\nconst BADGE_WRAP_CLASSES = \"h-auto min-h-5 whitespace-normal wrap-anywhere text-start\"\n\nconst badgeVariants = cva(\n  \"inline-flex w-fit max-w-full shrink-0 items-center justify-center-safe gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3\",\n  {\n    variants: {\n      variant: {\n        default: \"bg-primary text-primary-foreground [a&]:hover:bg-primary-hover\",\n        secondary:\n          \"bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90\",\n        destructive:\n          \"bg-destructive text-destructive-foreground focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40 [a&]:hover:bg-destructive/90 dark:[a&]:hover:bg-destructive/50\",\n        outline:\n          \"border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground\",\n        ghost: \"[a&]:hover:bg-accent [a&]:hover:text-accent-foreground\",\n        link: \"text-link underline-offset-4 [a&]:hover:underline\",\n        tag: \"h-5 rounded-xs px-1.5 py-0 text-sm font-normal\",\n      },\n      color: {\n        none: \"\",\n        default: \"\",\n        gray: \"\",\n        brown: \"\",\n        orange: \"\",\n        yellow: \"\",\n        green: \"\",\n        blue: \"\",\n        purple: \"\",\n        pink: \"\",\n        red: \"\",\n      },",
      ours: "const badgeVariants = cva(BADGE_CLASS.root, {\n  variants: {\n    variant: {\n      default: BADGE_CLASS.variant.default,\n      secondary: BADGE_CLASS.variant.secondary,\n      destructive: BADGE_CLASS.variant.destructive,\n      outline: BADGE_CLASS.variant.outline,\n      ghost: BADGE_CLASS.variant.ghost,\n      link: BADGE_CLASS.variant.link,\n      tag: BADGE_CLASS.variant.tag,",
    },
    {
      reason: "badge: the look lives in the theme's component classes (`src/component-classes.ts`); the badge renders a few short classes, not the whole utility list, per use (issue 2176)",
      upstream: "    // A destructive badge keeps its own fill and text whatever its colour.\n    compoundVariants: Object.entries(TAG_COLORS).map(([color, className]) => ({\n      variant: [...COLORED_VARIANTS],\n      color: color as keyof typeof TAG_COLORS,\n      className,\n    })),\n    defaultVariants: {\n      variant: \"default\",\n      color: \"none\",",
      ours: "    color: {\n      none: \"\",\n      default: \"\",\n      gray: \"\",\n      brown: \"\",\n      orange: \"\",\n      yellow: \"\",\n      green: \"\",\n      blue: \"\",\n      purple: \"\",\n      pink: \"\",\n      red: \"\",",
    },
    {
      reason: "badge: the look lives in the theme's component classes (`src/component-classes.ts`); the badge renders a few short classes, not the whole utility list, per use (issue 2176)",
      upstream: "  }\n)",
      ours: "  },\n  // A destructive badge keeps its own fill and text whatever its colour.\n  compoundVariants: COLORS.map((color) => ({\n    variant: [...COLORED_VARIANTS],\n    color,\n    className: BADGE_CLASS.color[color],\n  })),\n  defaultVariants: {\n    variant: \"default\",\n    color: \"none\",\n  },\n})",
    },
    {
      reason: "badge: the look lives in the theme's component classes (`src/component-classes.ts`); the badge renders a few short classes, not the whole utility list, per use (issue 2176)",
      upstream: "      className={cn(badgeVariants({ variant, color }), wrap && BADGE_WRAP_CLASSES, className)}",
      ours: "      className={cn(badgeVariants({ variant, color }), wrap && BADGE_CLASS.wrap, className)}",
    },
  ],
  "breadcrumb": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { en as messages } from \"../messages/en.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  return <nav aria-label=\"breadcrumb\" data-slot=\"breadcrumb\" {...props} />",
      ours: "  return <nav aria-label={messages.breadcrumb.label} data-slot=\"breadcrumb\" {...props} />",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "function BreadcrumbEllipsis({\n  className,",
      ours: "function BreadcrumbEllipsis({\n  className,\n  label = messages.breadcrumb.more,",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  ...props\n}: React.ComponentProps<\"span\">) {",
      ours: "  ...props\n}: React.ComponentProps<\"span\"> & {\n  // The hidden \"more\" text, from the app's message layer.\n  label?: string\n}) {",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "      <span className=\"sr-only\">More</span>",
      ours: "      <span className=\"sr-only\">{label}</span>",
    },
  ],
  "button-group": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { Separator } from \"@/registry/new-york-v4/ui/separator\"",
      ours: "import { Separator } from \"./separator.js\"",
    },
    {
      reason: "button group: no shadows",
      upstream: "        \"flex items-center gap-2 rounded-md border bg-muted px-4 text-sm font-medium shadow-xs [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4\",",
      ours: "        \"flex items-center gap-2 rounded-md border bg-muted px-4 text-sm font-medium [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4\",",
    },
    {
      reason: "button group: the separator in `border` (WCAG 1.4.11 non-text contrast)",
      upstream: "        \"relative m-0! self-stretch bg-input data-[orientation=vertical]:h-auto\",",
      ours: "        \"relative m-0! self-stretch bg-border data-[orientation=vertical]:h-auto\",",
    },
  ],
  "button": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "button: tighter gap, the theme's focus ring",
      upstream: "  \"inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",",
      ours: "  \"inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",",
    },
    {
      reason: "button: the `primary-hover` token",
      upstream: "        default: \"bg-primary text-primary-foreground hover:bg-primary/90\",",
      ours: "        default: \"bg-primary text-primary-foreground hover:bg-primary-hover\",",
    },
    {
      reason: "button: the `destructive-foreground` token, dark hover `destructive/50` (WCAG AA contrast)",
      upstream: "          \"bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40\",",
      ours: "          \"bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:hover:bg-destructive/50 dark:focus-visible:ring-destructive/40\",",
    },
    {
      reason: "button: thin `border` outline whose hover tint is layered over its opaque background, no shadows, `secondary` hover `accent-strong`, the Notion ghost, links in `text-link`, a `floating` variant for buttons over content",
      upstream: "          \"border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50\",\n        secondary:\n          \"bg-secondary text-secondary-foreground hover:bg-secondary/80\",\n        ghost:\n          \"hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50\",\n        link: \"text-primary underline-offset-4 hover:underline\",",
      ours: "          \"border border-border bg-background hover:bg-linear-to-r hover:from-accent hover:to-accent hover:text-accent-foreground\",\n        secondary: \"bg-secondary text-secondary-foreground hover:bg-accent-strong\",\n        ghost: \"text-muted-foreground hover:bg-accent hover:text-foreground\",\n        link: \"text-link underline-offset-4 hover:underline\",\n        floating:\n          \"bg-background text-foreground shadow-menu hover:bg-linear-to-r hover:from-accent hover:to-accent aria-expanded:bg-linear-to-r aria-expanded:from-accent-strong aria-expanded:to-accent-strong disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none\",",
    },
    {
      reason: "button: 28 px, a smaller padding on the icon side",
      upstream: "        default: \"h-9 px-4 py-2 has-[>svg]:px-3\",",
      ours: "        default:\n          \"h-7 px-2.5 has-[>svg:first-child]:pl-2 has-[>svg:last-child]:pr-2\",",
    },
    {
      reason: "button: sizes 24/32 px and the icon sizes",
      upstream: "        sm: \"h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5\",\n        lg: \"h-10 rounded-md px-6 has-[>svg]:px-4\",\n        icon: \"size-9\",",
      ours: "        sm: \"h-6 gap-1 rounded-md px-2 text-[13px] has-[>svg:first-child]:pl-1.5 has-[>svg:last-child]:pr-1.5\",\n        lg: \"h-8 rounded-md px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5\",\n        icon: \"size-7\",",
    },
    {
      reason: "button: the icon sizes 24/32 px",
      upstream: "        \"icon-sm\": \"size-8\",\n        \"icon-lg\": \"size-10\",",
      ours: "        \"icon-sm\": \"size-6\",\n        \"icon-lg\": \"size-8\",",
    },
    {
      reason: "button: the touch sizes at the `touch-target` token, 44 px (#859); the touch-compact sizes, 44 px below `md` and the pointer size from `md` (#1536)",
      upstream: "        \"icon-lg\": \"size-8\",\n      },",
      ours: "        \"icon-lg\": \"size-8\",\n        touch:\n          \"h-touch-target px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5\",\n        \"icon-touch\": \"size-touch-target\",\n        // The touch size below `md`, the pointer size from `md` up.\n        \"touch-compact\":\n          \"h-touch-target px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5 md:h-7 md:px-2.5 md:has-[>svg:first-child]:pl-2 md:has-[>svg:last-child]:pr-2\",\n        \"icon-touch-compact\": \"size-touch-target md:size-7\",\n      },",
    },
    {
      reason: "button: the look lives in the theme's component classes (`src/component-classes.ts`); the button renders three short classes, not the whole utility list, per use (issue 2176)",
      upstream: "import { cva, type VariantProps } from \"class-variance-authority\"",
      ours: "import { cva, type VariantProps } from \"class-variance-authority\"\nimport { BUTTON_CLASS } from \"../component-classes.js\"",
    },
    {
      reason: "button: the look lives in the theme's component classes (`src/component-classes.ts`); the button renders three short classes, not the whole utility list, per use (issue 2176)",
      upstream: "const buttonVariants = cva(\n  \"inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",\n  {\n    variants: {\n      variant: {\n        default: \"bg-primary text-primary-foreground hover:bg-primary-hover\",\n        destructive:\n          \"bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:hover:bg-destructive/50 dark:focus-visible:ring-destructive/40\",\n        outline:\n          \"border border-border bg-background hover:bg-linear-to-r hover:from-accent hover:to-accent hover:text-accent-foreground\",\n        secondary: \"bg-secondary text-secondary-foreground hover:bg-accent-strong\",\n        ghost: \"text-muted-foreground hover:bg-accent hover:text-foreground\",\n        link: \"text-link underline-offset-4 hover:underline\",\n        floating:\n          \"bg-background text-foreground shadow-menu hover:bg-linear-to-r hover:from-accent hover:to-accent aria-expanded:bg-linear-to-r aria-expanded:from-accent-strong aria-expanded:to-accent-strong disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none\",\n      },\n      size: {\n        default:\n          \"h-7 px-2.5 has-[>svg:first-child]:pl-2 has-[>svg:last-child]:pr-2\",\n        xs: \"h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3\",\n        sm: \"h-6 gap-1 rounded-md px-2 text-[13px] has-[>svg:first-child]:pl-1.5 has-[>svg:last-child]:pr-1.5\",\n        lg: \"h-8 rounded-md px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5\",\n        icon: \"size-7\",\n        \"icon-xs\": \"size-6 rounded-md [&_svg:not([class*='size-'])]:size-3\",\n        \"icon-sm\": \"size-6\",\n        \"icon-lg\": \"size-8\",\n        touch:\n          \"h-touch-target px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5\",\n        \"icon-touch\": \"size-touch-target\",\n        // The touch size below `md`, the pointer size from `md` up.\n        \"touch-compact\":\n          \"h-touch-target px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5 md:h-7 md:px-2.5 md:has-[>svg:first-child]:pl-2 md:has-[>svg:last-child]:pr-2\",\n        \"icon-touch-compact\": \"size-touch-target md:size-7\",\n      },",
      ours: "// The look lives in the theme's component classes (`component-classes.ts`): a button renders three short classes.\nconst buttonVariants = cva(BUTTON_CLASS.root, {\n  variants: {\n    variant: {\n      default: BUTTON_CLASS.variant.default,\n      destructive: BUTTON_CLASS.variant.destructive,\n      outline: BUTTON_CLASS.variant.outline,\n      secondary: BUTTON_CLASS.variant.secondary,\n      ghost: BUTTON_CLASS.variant.ghost,\n      link: BUTTON_CLASS.variant.link,\n      floating: BUTTON_CLASS.variant.floating,",
    },
    {
      reason: "button: the look lives in the theme's component classes (`src/component-classes.ts`); the button renders three short classes, not the whole utility list, per use (issue 2176)",
      upstream: "    defaultVariants: {\n      variant: \"default\",\n      size: \"default\",",
      ours: "    size: {\n      default: BUTTON_CLASS.size.default,\n      xs: BUTTON_CLASS.size.xs,\n      sm: BUTTON_CLASS.size.sm,\n      lg: BUTTON_CLASS.size.lg,\n      icon: BUTTON_CLASS.size.icon,\n      \"icon-xs\": BUTTON_CLASS.size[\"icon-xs\"],\n      \"icon-sm\": BUTTON_CLASS.size[\"icon-sm\"],\n      \"icon-lg\": BUTTON_CLASS.size[\"icon-lg\"],\n      touch: BUTTON_CLASS.size.touch,\n      \"icon-touch\": BUTTON_CLASS.size[\"icon-touch\"],\n      \"touch-compact\": BUTTON_CLASS.size[\"touch-compact\"],\n      \"icon-touch-compact\": BUTTON_CLASS.size[\"icon-touch-compact\"],",
    },
    {
      reason: "button: the look lives in the theme's component classes (`src/component-classes.ts`); the button renders three short classes, not the whole utility list, per use (issue 2176)",
      upstream: "  }\n)",
      ours: "  },\n  defaultVariants: {\n    variant: \"default\",\n    size: \"default\",\n  },\n})",
    },
  ],
  "card": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "card: radius 8 and `shadow-card` instead of a border",
      upstream: "        \"flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm\",",
      ours: "        \"flex flex-col gap-6 rounded-lg bg-card py-6 text-card-foreground shadow-card\",",
    },
  ],
  "checkbox": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: the minus icon of the indeterminate state (#1514)",
      upstream: "import { CheckIcon } from \"lucide-react\"",
      ours: "import { CheckIcon, MinusIcon } from \"lucide-react\"",
    },
    {
      reason: "checkbox: 16 px, radius 3, a 1.5 px `muted-foreground` border, the theme's focus ring, the indeterminate state filled like the checked one (#1514)",
      upstream: "        \"peer size-4 shrink-0 rounded-[4px] border border-input shadow-xs transition-shadow outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:bg-input/30 dark:aria-invalid:ring-destructive/40 dark:data-[state=checked]:bg-primary\",",
      ours: "        \"peer size-4 shrink-0 rounded-xs border-[1.5px] border-muted-foreground transition-shadow outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground dark:aria-invalid:ring-destructive/40 dark:data-[state=checked]:bg-primary dark:data-[state=indeterminate]:bg-primary\",",
    },
    {
      reason: "checkbox: the indeterminate state draws a minus sign, the checked state the tick, both in the filled box (#1514)",
      upstream: "        className=\"grid place-content-center text-current transition-none\"\n      >\n        <CheckIcon className=\"size-3.5\" />",
      ours: "        className=\"group/checkbox-indicator grid place-content-center text-current transition-none\"\n      >\n        <CheckIcon className=\"size-3.5 group-data-[state=indeterminate]/checkbox-indicator:hidden\" />\n        <MinusIcon className=\"hidden size-3.5 group-data-[state=indeterminate]/checkbox-indicator:block\" />",
    },
  ],
  "collapsible": [
  ],
  "command": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { en as messages } from \"../messages/en.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "} from \"@/registry/new-york-v4/ui/dialog\"",
      ours: "} from \"./dialog.js\"",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  title = \"Command Palette\",\n  description = \"Search for a command to run...\",",
      ours: "  title = messages.command.title,\n  description = messages.command.description,",
    },
    {
      reason: "a11y (#809): the dialog's title names the search field through cmdk's `label` (its `aria-labelledby` wins over `aria-label`)",
      upstream: "        <Command className=",
      ours: "        <Command label={title} className=",
    },
    {
      reason: "input row (#809): trailing content after the input and the row's classes from the app",
      upstream: "function CommandInput({\n  className,\n  ...props\n}: React.ComponentProps<typeof CommandPrimitive.Input>) {\n  return (\n    <div\n      data-slot=\"command-input-wrapper\"\n      className=\"flex h-9 items-center gap-2 border-b px-3\"\n    >",
      ours: "function CommandInput({\n  className,\n  wrapperClassName,\n  children,\n  ...props\n}: React.ComponentProps<typeof CommandPrimitive.Input> & {\n  /** Classes for the input row (e.g. its height), merged after the row's own. */\n  wrapperClassName?: string\n  /** Content at the end of the input row, after the input (e.g. a `Kbd`). */\n  children?: React.ReactNode\n}) {\n  return (\n    <div\n      data-slot=\"command-input-wrapper\"\n      className={cn(\"flex h-9 items-center gap-2 border-b px-3\", wrapperClassName)}\n    >",
    },
    {
      reason: "input row (#809): trailing content after the input and the row's classes from the app",
      upstream: "        {...props}\n      />\n    </div>\n  )\n}\n\nfunction CommandList(",
      ours: "        {...props}\n      />\n      {children}\n    </div>\n  )\n}\n\nfunction CommandList(",
    },
    {
      reason: "menu item: radius 6, at least 28 px high",
      upstream: "        \"relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground\",",
      ours: "        \"relative flex cursor-default items-center gap-2 rounded-md min-h-7 px-2 py-1 text-sm outline-hidden select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground\",",
    },
  ],
  "dialog": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { en as messages } from \"../messages/en.js\"\nimport { BackLayerScope, useCloseOnBack, useWindowOpenState } from \"../lib/use-close-on-back.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { Button } from \"@/registry/new-york-v4/ui/button\"",
      ours: "import { Button } from \"./button.js\"",
    },
    {
      reason: "overlay: the `overlay` token instead of `bg-black/50`; it leaves with its content (the content's exit duration), else a dialog reopened while its content fades out portals the overlay above it",
      upstream: "        \"fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0\",",
      ours: "        \"fixed inset-0 z-50 bg-overlay duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0\",",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  showCloseButton = true,",
      ours: "  showCloseButton = true,\n  closeLabel = messages.dialog.close,",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "}: React.ComponentProps<typeof DialogPrimitive.Content> & {\n  showCloseButton?: boolean",
      ours: "}: React.ComponentProps<typeof DialogPrimitive.Content> & {\n  showCloseButton?: boolean\n  // The close button's hidden text, from the app's message layer.\n  closeLabel?: string",
    },
    {
      reason: "dialog: radius 10 and `shadow-dialog`, no border, a raised surface on `popover` so it stands out from the dimmed page in the dark theme (#1310)",
      upstream: "          \"fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:max-w-lg\",",
      ours: "          \"fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-xl bg-popover p-6 text-popover-foreground shadow-dialog duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:max-w-lg\",",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "            <span className=\"sr-only\">Close</span>",
      ours: "            <span className=\"sr-only\">{closeLabel}</span>",
    },
    {
      reason: "dialog: the close button's touch size, 44 x 44 around the same icon (#880)",
      upstream: "  closeLabel = messages.dialog.close,\n  ...props",
      ours: "  closeLabel = messages.dialog.close,\n  closeButtonSize = \"default\",\n  ...props",
    },
    {
      reason: "dialog: the close button's touch size, 44 x 44 around the same icon (#880)",
      upstream: "  closeLabel?: string\n}) {",
      ours: "  closeLabel?: string\n  // `touch` draws the close button 44 x 44, centred on the same icon.\n  closeButtonSize?: \"default\" | \"touch\"\n}) {",
    },
    {
      reason: "dialog: the close button's touch size, 44 x 44 around the same icon (#880)",
      upstream: "            className=\"absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\"",
      ours: "            className={cn(\n              \"absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",\n              closeButtonSize === \"touch\" &&\n                \"top-0.5 right-0.5 inline-flex size-touch-target items-center justify-center rounded-md\"\n            )}",
    },
    {
      reason: "dialog: sizes: wide, half the viewport from `lg` (#902); lg, a centred popup; sm, a small one",
      upstream: "  closeButtonSize = \"default\",\n  ...props",
      ours: "  closeButtonSize = \"default\",\n  size = \"default\",\n  ...props",
    },
    {
      reason: "dialog: sizes: wide, half the viewport from `lg` (#902); lg, a centred popup; sm, a small one",
      upstream: "  closeButtonSize?: \"default\" | \"touch\"\n}) {",
      ours: "  closeButtonSize?: \"default\" | \"touch\"\n  // `wide` is half the viewport from `lg`, `max-w-lg` below it.\n  // `lg` is the standard popup: a quarter of the viewport free on every side from `lg`, its content scrolling.\n  // `sm` is a small popup for little data, narrower than the default.\n  size?: \"sm\" | \"default\" | \"wide\" | \"lg\"\n}) {",
    },
    {
      reason: "dialog: sizes: wide, half the viewport from `lg` (#902); lg, a centred popup; sm, a small one",
      upstream: "zoom-in-95 sm:max-w-lg\",\n          className",
      ours: "zoom-in-95 sm:max-w-lg\",\n          size === \"wide\" && \"lg:max-w-1/2\",\n          size === \"lg\" &&\n            \"flex h-[calc(100dvh-2rem)] flex-col overflow-y-auto sm:h-3/4 sm:max-w-3/4 lg:h-1/2 lg:min-h-96 lg:max-w-1/2\",\n          size === \"sm\" && \"max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md\",\n          className",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop (#903)",
      upstream: "  showCloseButton = false,\n  children,",
      ours: "  showCloseButton = false,\n  closeLabel = messages.dialog.close,\n  children,",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop (#903)",
      upstream: "}: React.ComponentProps<\"div\"> & {\n  showCloseButton?: boolean\n}) {",
      ours: "}: React.ComponentProps<\"div\"> & {\n  showCloseButton?: boolean\n  // The close button's text, from the app's message layer.\n  closeLabel?: string\n}) {",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop (#903)",
      upstream: "<Button variant=\"outline\">Close</Button>",
      ours: "<Button variant=\"outline\">{closeLabel}</Button>",
    },
    {
      reason: "dialog: the footer's close button before its children, cancel then confirm (#921)",
      upstream: "      {children}\n      {showCloseButton && (\n        <DialogPrimitive.Close asChild>\n          <Button variant=\"outline\">{closeLabel}</Button>\n        </DialogPrimitive.Close>\n      )}\n",
      ours: "      {showCloseButton && (\n        <DialogPrimitive.Close asChild>\n          <Button variant=\"outline\">{closeLabel}</Button>\n        </DialogPrimitive.Close>\n      )}\n      {children}\n",
    },
    {
      reason: "focus: the content focuses its first form field on open, not a tooltip trigger before it, unless the app's `onOpenAutoFocus` prevents it (#1476)",
      upstream: "import { cn } from \"../lib/utils.js\"",
      ours: "import { withFirstFieldFocus } from \"../lib/focus-first-field.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "focus: the content focuses its first form field on open, not a tooltip trigger before it, unless the app's `onOpenAutoFocus` prevents it (#1476)",
      upstream: "  size = \"default\",\n  ...props",
      ours: "  size = \"default\",\n  onOpenAutoFocus,\n  ...props",
    },
    {
      reason: "focus: the content focuses its first form field on open, not a tooltip trigger before it, unless the app's `onOpenAutoFocus` prevents it (#1476)",
      upstream: "        data-slot=\"dialog-content\"\n",
      ours: "        data-slot=\"dialog-content\"\n        onOpenAutoFocus={withFirstFieldFocus(onOpenAutoFocus)}\n",
    },
    {
      reason: "dialog: the `form` size, a create or edit form 672 px wide from `md` that scrolls inside, and the sticky footer that stays at its bottom (#1515)",
      upstream: "  // `sm` is a small popup for little data, narrower than the default.\n  size?: \"sm\" | \"default\" | \"wide\" | \"lg\"",
      ours: "  // `sm` is a small popup for little data, narrower than the default.\n  // `form` is a create or edit form: `max-w-2xl` from `md`, its height by content, scrolling inside on a short screen.\n  size?: \"sm\" | \"default\" | \"wide\" | \"lg\" | \"form\"",
    },
    {
      reason: "dialog: the `form` size, a create or edit form 672 px wide from `md` that scrolls inside, and the sticky footer that stays at its bottom (#1515)",
      upstream: "          size === \"sm\" && \"max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md\",\n",
      ours: "          size === \"sm\" && \"max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md\",\n          size === \"form\" && \"max-h-[calc(100dvh-2rem)] overflow-y-auto md:max-w-2xl\",\n",
    },
    {
      reason: "dialog: the `form` size, a create or edit form 672 px wide from `md` that scrolls inside, and the sticky footer that stays at its bottom (#1515)",
      upstream: "  closeLabel = messages.dialog.close,\n  children,",
      ours: "  closeLabel = messages.dialog.close,\n  sticky = false,\n  children,",
    },
    {
      reason: "dialog: the `form` size, a create or edit form 672 px wide from `md` that scrolls inside, and the sticky footer that stays at its bottom (#1515)",
      upstream: "  // The close button's text, from the app's message layer.\n  closeLabel?: string\n}) {",
      ours: "  // The close button's text, from the app's message layer.\n  closeLabel?: string\n  // Keeps the footer at the bottom edge of a scrolling dialog, over the content's `p-6`.\n  sticky?: boolean\n}) {",
    },
    {
      reason: "dialog: the `form` size, a create or edit form 672 px wide from `md` that scrolls inside, and the sticky footer that stays at its bottom (#1515)",
      upstream: "      data-slot=\"dialog-footer\"\n      className={cn(\n        \"flex flex-col-reverse gap-2 sm:flex-row sm:justify-end\",\n",
      ours: "      data-slot=\"dialog-footer\"\n      data-sticky={sticky ? \"true\" : undefined}\n      className={cn(\n        \"flex flex-col-reverse gap-2 sm:flex-row sm:justify-end\",\n        sticky &&\n          \"sticky -bottom-6 -mx-6 -mb-6 border-t border-border bg-popover px-6 py-4\",\n",
    },
    {
      reason: "dialog: the sticky header that stays at the top of a scrolling dialog, the close button kept above it (#1576)",
      upstream: "                \"top-0.5 right-0.5 inline-flex size-touch-target items-center justify-center rounded-md\"\n            )}",
      ours: "                \"top-0.5 right-0.5 inline-flex size-touch-target items-center justify-center rounded-md\",\n              // Above a sticky header: sticky in the header's grid cell, or first in the `lg` column with its gap cancelled.\n              \"peer-data-[sticky=true]/dialog-header:sticky peer-data-[sticky=true]/dialog-header:z-20 peer-data-[sticky=true]/dialog-header:col-start-1 peer-data-[sticky=true]/dialog-header:row-start-1 peer-data-[sticky=true]/dialog-header:order-first peer-data-[sticky=true]/dialog-header:self-start peer-data-[sticky=true]/dialog-header:ml-auto peer-data-[sticky=true]/dialog-header:right-auto\",\n              closeButtonSize === \"touch\"\n                ? \"peer-data-[sticky=true]/dialog-header:-top-[1.375rem] peer-data-[sticky=true]/dialog-header:-mt-[1.375rem] peer-data-[sticky=true]/dialog-header:-mr-[1.375rem] peer-data-[sticky=true]/dialog-header:-mb-[2.375rem]\"\n                : \"peer-data-[sticky=true]/dialog-header:-top-2 peer-data-[sticky=true]/dialog-header:-mt-2 peer-data-[sticky=true]/dialog-header:-mr-2 peer-data-[sticky=true]/dialog-header:-mb-6 peer-data-[sticky=true]/dialog-header:h-4\"\n            )}",
    },
    {
      reason: "dialog: the sticky header that stays at the top of a scrolling dialog, the close button kept above it (#1576)",
      upstream: "function DialogHeader({ className, ...props }: React.ComponentProps<\"div\">) {\n  return (\n    <div\n      data-slot=\"dialog-header\"\n      className={cn(\"flex flex-col gap-2 text-center sm:text-left\", className)}\n      {...props}\n    />\n  )\n}",
      ours: "function DialogHeader({\n  className,\n  sticky = false,\n  ...props\n}: React.ComponentProps<\"div\"> & {\n  // Keeps the header at the top edge of a scrolling dialog, over the content's `p-6`, the close button above it.\n  sticky?: boolean\n}) {\n  return (\n    <div\n      data-slot=\"dialog-header\"\n      data-sticky={sticky ? \"true\" : undefined}\n      className={cn(\n        \"flex flex-col gap-2 text-center sm:text-left\",\n        sticky &&\n          \"peer/dialog-header sticky -top-6 z-10 col-start-1 row-start-1 -mx-6 -mt-6 border-b border-border bg-popover px-6 py-4 pr-12\",\n        className\n      )}\n      {...props}\n    />\n  )\n}",
    },
    {
      reason: "dialog: the `full` size, the whole window as a column that scrolls inside, its footer at the bottom and the safe-area insets kept clear (#1758)",
      upstream: "  // `form` is a create or edit form: `max-w-2xl` from `md`, its height by content, scrolling inside on a short screen.\n  size?: \"sm\" | \"default\" | \"wide\" | \"lg\" | \"form\"",
      ours: "  // `form` is a create or edit form: `max-w-2xl` from `md`, its height by content, scrolling inside on a short screen.\n  // `full` covers the whole window: a column at the top that scrolls inside, its footer at the bottom, the safe-area\n  // insets kept clear by transparent borders so the sticky header, footer and close button keep their offsets.\n  size?: \"sm\" | \"default\" | \"wide\" | \"lg\" | \"form\" | \"full\"",
    },
    {
      reason: "dialog: the `full` size, the whole window as a column that scrolls inside, its footer at the bottom and the safe-area insets kept clear (#1758)",
      upstream: "          size === \"form\" && \"max-h-[calc(100dvh-2rem)] overflow-y-auto md:max-w-2xl\",\n",
      ours: "          size === \"form\" && \"max-h-[calc(100dvh-2rem)] overflow-y-auto md:max-w-2xl\",\n          size === \"full\" &&\n            \"top-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-transparent border-t-[length:env(safe-area-inset-top)] border-r-[length:env(safe-area-inset-right)] border-b-[length:env(safe-area-inset-bottom)] border-l-[length:env(safe-area-inset-left)] sm:max-w-none [&>[data-slot=dialog-footer]]:mt-auto\",\n",
    },
    {
      reason: "dialog: the `inset` size, `full` below `lg` and a popup with a fifth of the window free on every side from `lg` (#1822)",
      upstream: "  // insets kept clear by transparent borders so the sticky header, footer and close button keep their offsets.\n  size?: \"sm\" | \"default\" | \"wide\" | \"lg\" | \"form\" | \"full\"",
      ours: "  // insets kept clear by transparent borders so the sticky header, footer and close button keep their offsets.\n  // `inset` is `full` below `lg` and, from `lg`, a rounded popup with a fifth of the window free on every side.\n  size?: \"sm\" | \"default\" | \"wide\" | \"lg\" | \"form\" | \"full\" | \"inset\"",
    },
    {
      reason: "dialog: the `inset` size, `full` below `lg` and a popup with a fifth of the window free on every side from `lg` (#1822)",
      upstream: "          size === \"full\" &&\n            \"top-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-transparent border-t-[length:env(safe-area-inset-top)] border-r-[length:env(safe-area-inset-right)] border-b-[length:env(safe-area-inset-bottom)] border-l-[length:env(safe-area-inset-left)] sm:max-w-none [&>[data-slot=dialog-footer]]:mt-auto\",\n",
      ours: "          (size === \"full\" || size === \"inset\") &&\n            \"top-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-transparent border-t-[length:env(safe-area-inset-top)] border-r-[length:env(safe-area-inset-right)] border-b-[length:env(safe-area-inset-bottom)] border-l-[length:env(safe-area-inset-left)] sm:max-w-none [&>[data-slot=dialog-footer]]:mt-auto\",\n          size === \"inset\" && \"lg:inset-[20%] lg:h-auto lg:max-h-none lg:w-auto lg:rounded-xl\",\n",
    },
    {
      reason: "back: the root holds its open state and gives the window a history entry, so the back gesture closes it first (#2032)",
      upstream: "function Dialog({\n  ...props\n}: React.ComponentProps<typeof DialogPrimitive.Root>) {\n  return <DialogPrimitive.Root data-slot=\"dialog\" {...props} />\n}",
      ours: "function Dialog({\n  open,\n  defaultOpen,\n  onOpenChange,\n  closeOnBack = true,\n  ...props\n}: React.ComponentProps<typeof DialogPrimitive.Root> & {\n  // The back gesture or button closes this window (the top one first) instead of leaving the page, and closing it\n  // another way leaves no extra back step. `false` for a window whose app keeps its own history entry.\n  closeOnBack?: boolean\n}) {\n  const [isOpen, setOpen] = useWindowOpenState({ open, defaultOpen, onOpenChange })\n  useCloseOnBack(isOpen, () => setOpen(false), closeOnBack)\n  return (\n    <BackLayerScope>\n      <DialogPrimitive.Root data-slot=\"dialog\" open={isOpen} onOpenChange={setOpen} {...props} />\n    </BackLayerScope>\n  )\n}"
    },
  ],
  "dropdown-menu": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "menu: radius 10 and `shadow-menu`, no border",
      upstream: "          \"z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",",
      ours: "          \"z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-menu data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",",
    },
    {
      reason: "menu item: radius 6, at least 28 px high, 44 px at the touch size (#880); a focused destructive item in dark is tinted `destructive/10` (WCAG AA contrast)",
      upstream: "        \"relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[inset]:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground data-[variant=destructive]:*:[svg]:text-destructive!\",",
      ours: "        \"relative flex cursor-default items-center gap-2 rounded-md px-2 py-1 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[inset]:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/10 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground data-[variant=destructive]:*:[svg]:text-destructive!\",\n        height,",
    },
    {
      reason: "menu item: radius 6, at least 28 px high, 44 px at the touch size (#880)",
      upstream: "      data-slot=\"dropdown-menu-checkbox-item\"\n      className={cn(\n        \"relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",",
      ours: "      data-slot=\"dropdown-menu-checkbox-item\"\n      className={cn(\n        \"relative flex cursor-default items-center gap-2 rounded-md py-1 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",\n        height,",
    },
    {
      reason: "menu item: radius 6, at least 28 px high, 44 px at the touch size (#880)",
      upstream: "      data-slot=\"dropdown-menu-radio-item\"\n      className={cn(\n        \"relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",",
      ours: "      data-slot=\"dropdown-menu-radio-item\"\n      className={cn(\n        \"relative flex cursor-default items-center gap-2 rounded-md py-1 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",\n        height,",
    },
    {
      reason: "menu shortcut: small muted text",
      upstream: "        \"px-2 py-1.5 text-sm font-medium data-[inset]:pl-8\",",
      ours: "        \"px-2 py-1.5 text-xs font-medium text-muted-foreground data-[inset]:pl-8\",",
    },
    {
      reason: "menu item: radius 6, at least 28 px high, 44 px at the touch size (#880)",
      upstream: "        \"flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[inset]:pl-8 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground\",",
      ours: "        \"flex cursor-default items-center gap-2 rounded-md px-2 py-1 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[inset]:pl-8 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground\",\n        height,",
    },
    {
      reason: "menu: radius 10 and `shadow-menu`, no border",
      upstream: "        \"z-50 min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",",
      ours: "        \"z-50 min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-xl bg-popover p-1 text-popover-foreground shadow-menu data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",",
    },
    {
      reason: "menu: the touch size at the `touch-target` token, 44 px; the items take their menu's size through context (#880)",
      upstream: "import { DropdownMenu as DropdownMenuPrimitive } from \"radix-ui\"\n",
      ours: "import { DropdownMenu as DropdownMenuPrimitive } from \"radix-ui\"\n\ntype DropdownMenuItemSize = \"default\" | \"touch\"\n\n// The items render in a portal, so a menu's size reaches them through context, not the DOM.\nconst DropdownMenuItemSizeContext =\n  React.createContext<DropdownMenuItemSize>(\"default\")\n\n// One height or the other: `cn` does not merge `min-h-7` with the theme's `touch-target` spacing.\nfunction useItemHeight(size: DropdownMenuItemSize | undefined) {\n  const menuSize = React.useContext(DropdownMenuItemSizeContext)\n  return (size ?? menuSize) === \"touch\" ? \"min-h-touch-target\" : \"min-h-7\"\n}\n",
    },
    {
      reason: "menu: the touch size at the `touch-target` token, 44 px; the items take their menu's size through context (#880)",
      upstream: "  ...props\n}: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {\n  return (\n    <DropdownMenuPrimitive.Portal>\n      <DropdownMenuPrimitive.Content\n        data-slot=\"dropdown-menu-content\"\n        sideOffset={sideOffset}\n        className={cn(\n          \"z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-menu data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",\n          className\n        )}\n        {...props}\n      />",
      ours: "  size = \"default\",\n  ...props\n}: React.ComponentProps<typeof DropdownMenuPrimitive.Content> & {\n  size?: DropdownMenuItemSize\n}) {\n  return (\n    <DropdownMenuPrimitive.Portal>\n      <DropdownMenuItemSizeContext.Provider value={size}>\n        <DropdownMenuPrimitive.Content\n          data-slot=\"dropdown-menu-content\"\n          sideOffset={sideOffset}\n          className={cn(\n            \"z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-menu data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",\n            className\n          )}\n          {...props}\n        />\n      </DropdownMenuItemSizeContext.Provider>",
    },
    {
      reason: "menu: the touch size at the `touch-target` token, 44 px; the items take their menu's size through context (#880)",
      upstream: "  variant = \"default\",\n  ...props",
      ours: "  variant = \"default\",\n  size,\n  ...props",
    },
    {
      reason: "menu: the touch size at the `touch-target` token, 44 px; the items take their menu's size through context (#880)",
      upstream: "  variant?: \"default\" | \"destructive\"\n}) {",
      ours: "  variant?: \"default\" | \"destructive\"\n  size?: DropdownMenuItemSize\n}) {\n  const height = useItemHeight(size)\n",
    },
    {
      reason: "menu: the touch size at the `touch-target` token, 44 px; the items take their menu's size through context (#880)",
      upstream: "  ...props\n}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem>) {",
      ours: "  size,\n  ...props\n}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem> & {\n  size?: DropdownMenuItemSize\n}) {\n  const height = useItemHeight(size)\n",
    },
    {
      reason: "menu: the touch size at the `touch-target` token, 44 px; the items take their menu's size through context (#880)",
      upstream: "  ...props\n}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {",
      ours: "  size,\n  ...props\n}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem> & {\n  size?: DropdownMenuItemSize\n}) {\n  const height = useItemHeight(size)\n",
    },
    {
      reason: "menu: the touch size at the `touch-target` token, 44 px; the items take their menu's size through context (#880)",
      upstream: "  children,\n  ...props",
      ours: "  children,\n  size,\n  ...props",
    },
    {
      reason: "menu: the touch size at the `touch-target` token, 44 px; the items take their menu's size through context (#880)",
      upstream: "}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & {\n  inset?: boolean\n}) {\n  return (",
      ours: "}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & {\n  inset?: boolean\n  size?: DropdownMenuItemSize\n}) {\n  const height = useItemHeight(size)\n\n  return (",
    },
  ],
  "empty": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "empty: hovered inline links in `text-link` (WCAG AA contrast)",
      upstream: "        \"text-sm/relaxed text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary\",",
      ours: "        \"text-sm/relaxed text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-link\",",
    },
  ],
  "field": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { Label } from \"@/registry/new-york-v4/ui/label\"\nimport { Separator } from \"@/registry/new-york-v4/ui/separator\"",
      ours: "import { Label } from \"./label.js\"\nimport { Separator } from \"./separator.js\"",
    },
    {
      reason: "field: hovered inline links in `text-link` (WCAG AA contrast)",
      upstream: "        \"[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary\",",
      ours: "        \"[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-link\",",
    },
  ],
  "input-group": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { Button } from \"@/registry/new-york-v4/ui/button\"\nimport { Input } from \"@/registry/new-york-v4/ui/input\"\nimport { Textarea } from \"@/registry/new-york-v4/ui/textarea\"",
      ours: "import { Button } from \"./button.js\"\nimport { Input } from \"./input.js\"\nimport { Textarea } from \"./textarea.js\"",
    },
    {
      reason: "field: 28 px high, grey `field` background, no shadow, the theme's focus ring",
      upstream: "        \"group/input-group relative flex w-full items-center rounded-md border border-input shadow-xs transition-[color,box-shadow] outline-none dark:bg-input/30\",\n        \"h-9 min-w-0 has-[>textarea]:h-auto\",",
      ours: "        \"group/input-group relative flex w-full items-center rounded-md border border-input bg-field transition-[color,box-shadow] outline-none\",\n        \"h-7 min-w-0 has-[>textarea]:h-auto\",",
    },
    {
      reason: "focus: `ring-2 ring-ring` instead of `ring-[3px] ring-ring/50`",
      upstream: "        \"has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:ring-[3px] has-[[data-slot=input-group-control]:focus-visible]:ring-ring/50\",",
      ours: "        \"has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-ring/50\",",
    },
    {
      reason: "input group: the theme's radius scale",
      upstream: "  \"flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 [&>kbd]:rounded-[calc(var(--radius)-5px)] [&>svg:not([class*='size-'])]:size-4\",",
      ours: "  \"flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 [&>kbd]:rounded-xs [&>svg:not([class*='size-'])]:size-4\",",
    },
    {
      reason: "input group: the theme's radius scale",
      upstream: "        xs: \"h-6 gap-1 rounded-[calc(var(--radius)-5px)] px-2 has-[>svg]:px-2 [&>svg:not([class*='size-'])]:size-3.5\",",
      ours: "        xs: \"h-6 gap-1 rounded-sm px-2 has-[>svg]:px-2 [&>svg:not([class*='size-'])]:size-3.5\",",
    },
    {
      reason: "input group: the theme's radius scale",
      upstream: "          \"size-6 rounded-[calc(var(--radius)-5px)] p-0 has-[>svg]:p-0\",",
      ours: "          \"size-6 rounded-sm p-0 has-[>svg]:p-0\",",
    },
  ],
  "input": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "field: 28 px high, grey `field` background, no shadow, the theme's focus ring",
      upstream: "        \"h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30\",\n        \"focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50\",",
      ours: "        \"h-7 w-full min-w-0 rounded-md border border-input bg-field px-2.5 py-1 text-base transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm\",\n        \"focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring\",",
    },
  ],
  "item": [
    {
      reason: "client module: the ItemGroup context needs React's client API, so a Server Component can import the package root (issue #770)",
      upstream: "import * as React from \"react\"",
      ours: "\"use client\"\n\nimport * as React from \"react\"",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js`; ItemGroup tells its items they are list items",
      upstream: "import { Separator } from \"@/registry/new-york-v4/ui/separator\"",
      ours: "import { Separator } from \"./separator.js\"\n\n// Set by ItemGroup so that its items render as list items (axe aria-required-children).\nconst ItemGroupContext = React.createContext(false)",
    },
    {
      reason: "item group: provides the list context to its items (axe aria-required-children)",
      upstream: "    <div\n      role=\"list\"\n      data-slot=\"item-group\"\n      className={cn(\"group/item-group flex flex-col\", className)}\n      {...props}\n    />",
      ours: "    <ItemGroupContext.Provider value={true}>\n      <div\n        role=\"list\"\n        data-slot=\"item-group\"\n        className={cn(\"group/item-group flex flex-col\", className)}\n        {...props}\n      />\n    </ItemGroupContext.Provider>",
    },
    {
      reason: "focus: `ring-2 ring-ring` instead of `ring-[3px] ring-ring/50`",
      upstream: "  \"group/item flex flex-wrap items-center rounded-md border border-transparent text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-accent/50\",",
      ours: "  \"group/item flex flex-wrap items-center rounded-md border border-transparent text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring [a]:transition-colors [a]:hover:bg-accent/50\",",
    },
    {
      reason: "item: `role=listitem` inside an ItemGroup, except an asChild item that keeps its child's role",
      upstream: "  const Comp = asChild ? Slot.Root : \"div\"",
      ours: "  const Comp = asChild ? Slot.Root : \"div\"\n  const isInGroup = React.useContext(ItemGroupContext)\n  // An asChild item keeps its child's own role (a link stays a link).\n  const role = isInGroup && !asChild ? \"listitem\" : undefined",
    },
    {
      reason: "item: `role=listitem` inside an ItemGroup, except an asChild item that keeps its child's role",
      upstream: "    <Comp",
      ours: "    <Comp\n      role={role}",
    },
    {
      reason: "item: hovered inline links in `text-link` (WCAG AA contrast)",
      upstream: "        \"[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary\",",
      ours: "        \"[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-link\",",
    },
  ],
  "kbd": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
  ],
  "label": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
  ],
  "popover": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "menu: radius 10 and `shadow-menu`, no border",
      upstream: "          \"z-50 w-72 origin-(--radix-popover-content-transform-origin) rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-hidden data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",",
      ours: "          \"z-50 w-72 origin-(--radix-popover-content-transform-origin) rounded-xl bg-popover p-4 text-popover-foreground shadow-menu outline-hidden data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",",
    },
  ],
  "progress": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "imports: relative paths with `.js`; a caller's fill class is detected; the indeterminate fill's classes",
      upstream: "import { Progress as ProgressPrimitive } from \"radix-ui\"\n",
      ours: "import { Progress as ProgressPrimitive } from \"radix-ui\"\n\nconst FILL_CLASS = /(^|\\s)bg-/\n\n// Without a value the fill is a third of the track sliding across it for ever (tw-animate-css's exit slide, which\n// adds to the `translate` that parks it left of the track); with reduced motion it stands still, full and faint.\nconst INDETERMINATE_CLASS = [\n  \"data-[state=indeterminate]:w-1/3\",\n  \"data-[state=indeterminate]:-translate-x-full\",\n  \"data-[state=indeterminate]:animate-out\",\n  \"data-[state=indeterminate]:slide-out-to-right-[400%]\",\n  \"data-[state=indeterminate]:repeat-infinite\",\n  \"data-[state=indeterminate]:duration-1500\",\n  \"data-[state=indeterminate]:ease-in-out\",\n  \"motion-reduce:data-[state=indeterminate]:animate-none\",\n  \"motion-reduce:data-[state=indeterminate]:w-full\",\n  \"motion-reduce:data-[state=indeterminate]:translate-x-0\",\n  \"motion-reduce:data-[state=indeterminate]:opacity-50\",\n].join(\" \")\n\nfunction hasFillClass(className: string | undefined): boolean {\n  return className !== undefined && FILL_CLASS.test(className)\n}\n",
    },
    {
      reason: "progress: `indicatorClassName` styles the fill",
      upstream: "  className,",
      ours: "  className,\n  indicatorClassName,",
    },
    {
      reason: "progress: `indicatorClassName` styles the fill",
      upstream: "}: React.ComponentProps<typeof ProgressPrimitive.Root>) {",
      ours: "}: React.ComponentProps<typeof ProgressPrimitive.Root> & {\n  /** Classes merged over the indicator's, e.g. another fill colour. */\n  indicatorClassName?: string\n}) {",
    },
    {
      reason: "progress: `indicatorClassName` styles the fill",
      upstream: "      data-slot=\"progress\"",
      ours: "      data-slot=\"progress\"\n      value={value}",
    },
    {
      reason: "progress: 6 px",
      upstream: "        \"relative h-2 w-full overflow-hidden rounded-full bg-primary/20\",",
      ours: "        \"relative h-1.5 w-full overflow-hidden rounded-full bg-primary/20\",",
    },
    {
      reason: "progress: `indicatorClassName` styles the fill; in dark the default fill is `link` (WCAG 1.4.11 non-text contrast); the indeterminate fill",
      upstream: "        className=\"h-full w-full flex-1 bg-primary transition-all\"",
      ours: "        className={cn(\n          \"h-full w-full flex-1 bg-primary transition-all\",\n          INDETERMINATE_CLASS,\n          // In dark the default fill is the lighter link blue, so it reaches 3:1 against its track; a fill colour of\n          // the caller's own replaces both.\n          !hasFillClass(indicatorClassName) && \"dark:bg-link\",\n          indicatorClassName\n        )}",
    },
    {
      reason: "progress: without a value no parked transform, so the indeterminate fill can slide",
      upstream: "        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}",
      ours: "        style={value == null ? undefined : { transform: `translateX(-${100 - value}%)` }}",
    },
  ],
  "radio-group": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "radio: 16 px, a 1.5 px `muted-foreground` border that turns `primary` when checked, no shadow, the theme's focus ring",
      upstream: "        \"aspect-square size-4 shrink-0 rounded-full border border-input text-primary shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:ring-destructive/40\",",
      ours: "        \"aspect-square size-4 shrink-0 rounded-full border-[1.5px] border-muted-foreground text-primary transition-shadow outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=checked]:border-primary dark:aria-invalid:ring-destructive/40\",",
    },
  ],
  "scroll-area": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "scroll area: `viewportProps` reach the viewport",
      upstream: "  children,",
      ours: "  children,\n  viewportProps,",
    },
    {
      reason: "scroll area: `viewportProps` reach the viewport",
      upstream: "}: React.ComponentProps<typeof ScrollAreaPrimitive.Root>) {",
      ours: "}: React.ComponentProps<typeof ScrollAreaPrimitive.Root> & {\n  viewportProps?: React.ComponentProps<typeof ScrollAreaPrimitive.Viewport>\n}) {",
    },
    {
      reason: "scroll area: the viewport is focusable (axe scrollable-region-focusable)",
      upstream: "      className={cn(\"relative\", className)}\n      {...props}\n    >",
      ours: "      className={cn(\"relative\", className)}\n      {...props}\n    >\n      {/* Focusable, so keyboard users can scroll content without focusable elements (axe scrollable-region-focusable). */}",
    },
    {
      reason: "scroll area: the viewport is focusable (axe scrollable-region-focusable)",
      upstream: "      <ScrollAreaPrimitive.Viewport",
      ours: "      <ScrollAreaPrimitive.Viewport\n        tabIndex={0}",
    },
    {
      reason: "focus: `ring-2 ring-ring` instead of `ring-[3px] ring-ring/50`; `viewportProps` with their classes merged",
      upstream: "        className=\"size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1\"",
      ours: "        {...viewportProps}\n        className={cn(\n          \"size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-1\",\n          viewportProps?.className\n        )}",
    },
    {
      reason: "scroll area: `scrollbars` draws a horizontal bar, or both (#908)",
      upstream: "  viewportProps,",
      ours: "  viewportProps,\n  scrollbars = \"vertical\",",
    },
    {
      reason: "scroll area: `scrollbars` draws a horizontal bar, or both (#908)",
      upstream: "  viewportProps?: React.ComponentProps<typeof ScrollAreaPrimitive.Viewport>",
      ours: "  viewportProps?: React.ComponentProps<typeof ScrollAreaPrimitive.Viewport>\n  // Which bars it draws: `horizontal` for a strip wider than its box, `both` for a table.\n  scrollbars?: \"vertical\" | \"horizontal\" | \"both\"",
    },
    {
      reason: "scroll area: `scrollbars` draws a horizontal bar, or both (#908)",
      upstream: "      <ScrollBar />",
      ours: "      {scrollbars !== \"horizontal\" && <ScrollBar />}\n      {scrollbars !== \"vertical\" && <ScrollBar orientation=\"horizontal\" />}",
    },
  ],
  "select": [
    {
      reason: "select: the touch size at the `touch-target` token, 44 px; the items take their list's size through context (#859)",
      upstream: "import { Select as SelectPrimitive } from \"radix-ui\"\n\nfunction Select({",
      ours: "import { Select as SelectPrimitive } from \"radix-ui\"\n\ntype SelectItemSize = \"default\" | \"touch\"\n\n// The items render in a portal, so a list's size reaches them through context, not the DOM.\nconst SelectItemSizeContext = React.createContext<SelectItemSize>(\"default\")\n\nfunction Select({",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "select: the touch size at the `touch-target` token, 44 px; the items take their list's size through context (#859)",
      upstream: "  size?: \"sm\" | \"default\"\n",
      ours: "  // `touch-compact` is the touch size below `md` and the default size from `md` up.\n  size?: \"sm\" | \"default\" | \"touch\" | \"touch-compact\"\n",
    },
    {
      reason: "field: 28 px high, grey `field` background, no shadow, the theme's focus ring; shrinks to its cell (`min-w-0 max-w-full`, the value clipped) instead of overflowing a narrow grid column",
      upstream: "        \"flex w-fit items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[placeholder]:text-muted-foreground data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground\",",
      ours: "        \"flex w-fit min-w-0 max-w-full items-center justify-between gap-2 rounded-md border border-input bg-field px-2.5 py-1 text-sm whitespace-nowrap transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[placeholder]:text-muted-foreground data-[size=default]:h-7 data-[size=sm]:h-6 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground\",",
    },
    {
      reason: "select: the touch size at the `touch-target` token, 44 px; the items take their list's size through context (#859)",
      upstream: "        className\n      )}\n      {...props}\n    >\n      {children}\n      <SelectPrimitive.Icon asChild>",
      ours: "        size === \"touch\" && \"h-touch-target\",\n        size === \"touch-compact\" && \"h-touch-target md:h-7\",\n        className\n      )}\n      {...props}\n    >\n      {children}\n      <SelectPrimitive.Icon asChild>",
    },
    {
      reason: "select: the touch size at the `touch-target` token, 44 px; the items take their list's size through context (#859)",
      upstream: "  align = \"center\",\n  ...props\n}: React.ComponentProps<typeof SelectPrimitive.Content>) {",
      ours: "  align = \"center\",\n  size = \"default\",\n  ...props\n}: React.ComponentProps<typeof SelectPrimitive.Content> & {\n  size?: SelectItemSize\n}) {",
    },
    {
      reason: "menu: radius 10 and `shadow-menu`, no border; the popper list clears the safe-area inset on the side it opens towards (#851)",
      upstream: "          \"relative z-50 max-h-(--radix-select-content-available-height) min-w-[8rem] origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-md data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",",
      ours: "          \"relative z-50 max-h-(--radix-select-content-available-height) data-[side=bottom]:max-h-[calc(var(--radix-select-content-available-height)-env(safe-area-inset-bottom))] data-[side=top]:max-h-[calc(var(--radix-select-content-available-height)-env(safe-area-inset-top))] min-w-[8rem] origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-xl bg-popover text-popover-foreground shadow-menu data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95\",",
    },
    {
      reason: "select: the touch size at the `touch-target` token, 44 px; the items take their list's size through context (#859)",
      upstream: "          {children}\n        </SelectPrimitive.Viewport>",
      ours: "          <SelectItemSizeContext.Provider value={size}>\n            {children}\n          </SelectItemSizeContext.Provider>\n        </SelectPrimitive.Viewport>",
    },
    {
      reason: "select: the touch size at the `touch-target` token, 44 px; the items take their list's size through context (#859)",
      upstream: "function SelectItem({\n  className,\n  children,\n  ...props\n}: React.ComponentProps<typeof SelectPrimitive.Item>) {\n",
      ours: "function SelectItem({\n  className,\n  children,\n  size,\n  ...props\n}: React.ComponentProps<typeof SelectPrimitive.Item> & {\n  size?: SelectItemSize\n}) {\n  const listSize = React.useContext(SelectItemSizeContext)\n\n",
    },
    {
      reason: "menu item: radius 6, at least 28 px high, 44 px at the touch size (#859)",
      upstream: "        \"relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2\",",
      ours: "        \"relative flex w-full cursor-default items-center gap-2 rounded-md py-1 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2\",\n        // One height or the other: `cn` does not merge `min-h-7` with the theme's `touch-target` spacing.\n        (size ?? listSize) === \"touch\" ? \"min-h-touch-target\" : \"min-h-7\",",
    },
  ],
  "separator": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
  ],
  "sheet": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { en as messages } from \"../messages/en.js\"\nimport { BackLayerScope, useCloseOnBack, useWindowOpenState } from \"../lib/use-close-on-back.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "overlay: the `overlay` token instead of `bg-black/50`; it leaves with its content (the content's exit duration), else a dialog reopened while its content fades out portals the overlay above it",
      upstream: "        \"fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0\",",
      ours: "        \"fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0\",",
    },
    {
      reason: "surface: a modal sheet is a raised surface on `popover`, so it stands out from the dimmed page in the dark theme (#1310)",
      upstream: "          \"fixed z-50 flex flex-col gap-4 bg-background shadow-lg transition ease-in-out data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:animate-in data-[state=open]:duration-500\",",
      ours: "          \"fixed z-50 flex flex-col gap-4 bg-popover text-popover-foreground shadow-lg transition ease-in-out data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:animate-in data-[state=open]:duration-500\",",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  showCloseButton = true,",
      ours: "  showCloseButton = true,\n  closeLabel = messages.sheet.close,",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  showCloseButton?: boolean",
      ours: "  showCloseButton?: boolean\n  // The close button's hidden text, from the app's message layer.\n  closeLabel?: string",
    },
    {
      reason: "safe area: a sheet pads by the screen's safe-area insets on the edges it touches (`viewport-fit=cover`, #851)",
      upstream: "            \"inset-y-0 right-0 h-full w-3/4 border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm\",",
      ours: "            \"inset-y-0 right-0 h-full pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] w-3/4 border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm\",",
    },
    {
      reason: "safe area: a sheet pads by the screen's safe-area insets on the edges it touches (`viewport-fit=cover`, #851)",
      upstream: "            \"inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm\",",
      ours: "            \"inset-y-0 left-0 h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm\",",
    },
    {
      reason: "safe area: a sheet pads by the screen's safe-area insets on the edges it touches (`viewport-fit=cover`, #851)",
      upstream: "            \"inset-x-0 top-0 h-auto border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top\",",
      ours: "            \"inset-x-0 top-0 h-auto pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top\",",
    },
    {
      reason: "safe area: a sheet pads by the screen's safe-area insets on the edges it touches (`viewport-fit=cover`, #851)",
      upstream: "            \"inset-x-0 bottom-0 h-auto border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom\",",
      ours: "            \"inset-x-0 bottom-0 h-auto pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom\",",
    },
    {
      reason: "safe area: the close button clears the top and right insets where the sheet touches those screen edges (#851)",
      upstream: "          <SheetPrimitive.Close className=\"absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-secondary\">",
      ours: "          <SheetPrimitive.Close\n            className={cn(\n              \"absolute rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-secondary\",\n              side === \"bottom\" ? \"top-4\" : \"top-[calc(--spacing(4)+env(safe-area-inset-top))]\",\n              side === \"left\" ? \"right-4\" : \"right-[calc(--spacing(4)+env(safe-area-inset-right))]\"\n            )}\n          >",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "            <span className=\"sr-only\">Close</span>",
      ours: "            <span className=\"sr-only\">{closeLabel}</span>",
    },
    {
      reason: "focus: the content focuses its first form field on open, not a tooltip trigger before it, unless the app's `onOpenAutoFocus` prevents it (#1476)",
      upstream: "import { cn } from \"../lib/utils.js\"",
      ours: "import { withFirstFieldFocus } from \"../lib/focus-first-field.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "focus: the content focuses its first form field on open, not a tooltip trigger before it, unless the app's `onOpenAutoFocus` prevents it (#1476)",
      upstream: "  closeLabel = messages.sheet.close,\n  ...props",
      ours: "  closeLabel = messages.sheet.close,\n  onOpenAutoFocus,\n  ...props",
    },
    {
      reason: "focus: the content focuses its first form field on open, not a tooltip trigger before it, unless the app's `onOpenAutoFocus` prevents it (#1476)",
      upstream: "        data-slot=\"sheet-content\"\n",
      ours: "        data-slot=\"sheet-content\"\n        onOpenAutoFocus={withFirstFieldFocus(onOpenAutoFocus)}\n",
    },
    {
      reason: "back: the root holds its open state and gives the window a history entry, so the back gesture closes it first (#2032)",
      upstream: "function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {\n  return <SheetPrimitive.Root data-slot=\"sheet\" {...props} />\n}",
      ours: "function Sheet({\n  open,\n  defaultOpen,\n  onOpenChange,\n  closeOnBack = true,\n  ...props\n}: React.ComponentProps<typeof SheetPrimitive.Root> & {\n  // The back gesture or button closes this window (the top one first) instead of leaving the page, and closing it\n  // another way leaves no extra back step. `false` for a window whose app keeps its own history entry.\n  closeOnBack?: boolean\n}) {\n  const [isOpen, setOpen] = useWindowOpenState({ open, defaultOpen, onOpenChange })\n  useCloseOnBack(isOpen, () => setOpen(false), closeOnBack)\n  return (\n    <BackLayerScope>\n      <SheetPrimitive.Root data-slot=\"sheet\" open={isOpen} onOpenChange={setOpen} {...props} />\n    </BackLayerScope>\n  )\n}"
    },
  ],
  "sidebar": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { en as messages } from \"../messages/en.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "sidebar: a collapse toggle for the desktop menu, `SidebarCollapseToggle` (#1676)",
      upstream: "import { PanelLeftIcon } from \"lucide-react\"",
      ours: "import { PanelLeftCloseIcon, PanelLeftIcon, PanelLeftOpenIcon } from \"lucide-react\"",
    },
    {
      reason: "imports: relative paths with `.js`, `useIsMobile` from the kit",
      upstream: "import { useIsMobile } from \"@/registry/new-york-v4/hooks/use-mobile\"\nimport { Button } from \"@/registry/new-york-v4/ui/button\"\nimport { Input } from \"@/registry/new-york-v4/ui/input\"\nimport { Separator } from \"@/registry/new-york-v4/ui/separator\"",
      ours: "import { useIsMobile } from \"@softure-ai/theme-kit/react\"\nimport { Button } from \"./button.js\"\nimport { Input } from \"./input.js\"\nimport { Separator } from \"./separator.js\"",
    },
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "} from \"@/registry/new-york-v4/ui/sheet\"\nimport { Skeleton } from \"@/registry/new-york-v4/ui/skeleton\"",
      ours: "} from \"./sheet.js\"\nimport { Skeleton } from \"./skeleton.js\"",
    },
    {
      reason: "sidebar: the kept state's cookie name and 400-day lifetime from a plain module a Server Component can read (#1676)",
      upstream: "import { Skeleton } from \"./skeleton.js\"",
      ours: "import { SIDEBAR_STATE_COOKIE, SIDEBAR_STATE_MAX_AGE } from \"./sidebar-state.js\"\nimport { Skeleton } from \"./skeleton.js\"",
    },
    {
      reason: "sidebar: the menu button's label (the tooltip and its positioning library) loads when a sidebar first folds to icons on a desk, so the provider leaves the wrapper",
      upstream: "import {\n  Tooltip,\n  TooltipContent,\n  TooltipProvider,\n  TooltipTrigger,\n} from \"@/registry/new-york-v4/ui/tooltip\"",
      ours: "import { requestSidebarTooltip, useSidebarTooltip } from \"../deferred/sidebar-tooltip-store.js\"\nimport type { TooltipContent } from \"./tooltip.js\"",
    },
    {
      reason: "sidebar: the kept state's cookie name and 400-day lifetime from a plain module a Server Component can read (#1676)",
      upstream: "const SIDEBAR_COOKIE_NAME = \"sidebar_state\"\nconst SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7",
      ours: "const SIDEBAR_COOKIE_NAME = SIDEBAR_STATE_COOKIE\nconst SIDEBAR_COOKIE_MAX_AGE = SIDEBAR_STATE_MAX_AGE",
    },
    {
      reason: "sidebar: only an uncontrolled sidebar writes the cookie",
      upstream: "        _setOpen(openState)",
      ours: "        _setOpen(openState)\n        // This sets the cookie to keep the sidebar state; a controlled sidebar keeps nothing in the browser.\n        document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`",
    },
    {
      reason: "sidebar: only an uncontrolled sidebar writes the cookie",
      upstream: "      }\n\n      // This sets the cookie to keep the sidebar state.\n      document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`",
      ours: "      }",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  collapsible = \"offcanvas\",",
      ours: "  collapsible = \"offcanvas\",\n  mobileTitle = messages.sidebar.mobileTitle,\n  mobileDescription = messages.sidebar.mobileDescription,",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  collapsible?: \"offcanvas\" | \"icon\" | \"none\"",
      ours: "  collapsible?: \"offcanvas\" | \"icon\" | \"none\"\n  // The phone sheet's accessible title and description, from the app's message layer.\n  mobileTitle?: string\n  mobileDescription?: string",
    },
    {
      reason: "safe area: no `p-0` on the phone sheet, so the sheet's safe-area insets stay (#851)",
      upstream: "          className=\"w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden\"",
      ours: "          className=\"w-(--sidebar-width) bg-sidebar text-sidebar-foreground [&>button]:hidden\"",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "            <SheetTitle>Sidebar</SheetTitle>\n            <SheetDescription>Displays the mobile sidebar.</SheetDescription>",
      ours: "            <SheetTitle>{mobileTitle}</SheetTitle>\n            <SheetDescription>{mobileDescription}</SheetDescription>",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "  onClick,",
      ours: "  onClick,\n  label = messages.sidebar.toggle,",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "}: React.ComponentProps<typeof Button>) {",
      ours: "}: React.ComponentProps<typeof Button> & {\n  // The hidden text of the toggle, from the app's message layer.\n  label?: string\n}) {",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "      <span className=\"sr-only\">Toggle Sidebar</span>",
      ours: "      <span className=\"sr-only\">{label}</span>",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "function SidebarRail({ className, ...props }: React.ComponentProps<\"button\">) {",
      ours: "function SidebarRail({\n  className,\n  label = messages.sidebar.toggle,\n  ...props\n}: React.ComponentProps<\"button\"> & {\n  // The rail's accessible name and tooltip, from the app's message layer.\n  label?: string\n}) {",
    },
    {
      reason: "sidebar: a collapse toggle for the desktop menu, `SidebarCollapseToggle` (#1676)",
      upstream: "function SidebarRail({",
      ours: "function SidebarCollapseToggle({\n  className,\n  onClick,\n  collapseLabel = messages.sidebar.collapse,\n  expandLabel = messages.sidebar.expand,\n  ...props\n}: React.ComponentProps<typeof Button> & {\n  // The toggle's name while the menu is open, and while it is folded, from the app's message layer.\n  collapseLabel?: string\n  expandLabel?: string\n}) {\n  const { open, setOpen } = useSidebar()\n  const Icon = open ? PanelLeftCloseIcon : PanelLeftOpenIcon\n\n  return (\n    <Button\n      data-sidebar=\"collapse-toggle\"\n      data-slot=\"sidebar-collapse-toggle\"\n      variant=\"ghost\"\n      size=\"icon\"\n      aria-label={open ? collapseLabel : expandLabel}\n      aria-expanded={open}\n      aria-keyshortcuts=\"Control+B Meta+B\"\n      className={cn(\"size-7 max-md:hidden\", className)}\n      onClick={(event) => {\n        onClick?.(event)\n        setOpen(!open)\n      }}\n      {...props}\n    >\n      <Icon />\n    </Button>\n  )\n}\n\nfunction SidebarRail({",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "      aria-label=\"Toggle Sidebar\"",
      ours: "      aria-label={label}",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "      title=\"Toggle Sidebar\"",
      ours: "      title={label}",
    },
    {
      reason: "sidebar: the group label in `muted-foreground` instead of `sidebar-foreground/70` (WCAG AA contrast)",
      upstream: "        \"flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium text-sidebar-foreground/70 ring-sidebar-ring outline-hidden transition-[margin,opacity] duration-200 ease-linear focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0\",",
      ours: "        \"flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium text-muted-foreground ring-sidebar-ring outline-hidden transition-[margin,opacity] duration-200 ease-linear focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0\",",
    },
    {
      reason: "sidebar: the menu skeleton's width is stable per item (pure render)",
      upstream: "  // Random width between 50 to 90%.",
      ours: "  // A width between 50 and 90%, stable per skeleton (shadcn draws a random one, which is impure during render).\n  const id = React.useId()",
    },
    {
      reason: "sidebar: the menu skeleton's width is stable per item (pure render)",
      upstream: "    return `${Math.floor(Math.random() * 40) + 50}%`\n  }, [])",
      ours: "    const seed = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0)\n    return `${(seed % 40) + 50}%`\n  }, [id])",
    },
      {
      reason: "sidebar: a collapse toggle for the desktop menu, `SidebarCollapseToggle` (#1676)",
      upstream: "  SidebarTrigger,\n  useSidebar,",
      ours: "  SidebarTrigger,\n  SidebarCollapseToggle,\n  useSidebar,",
    },
    {
      reason: "sidebar: the phone sheet closes on a press on a page link, `closeOnNavigate` turns it off (#2075)",
      upstream: "import { en as messages } from \"../messages/en.js\"\nimport { cn } from \"../lib/utils.js\"",
      ours: "import { en as messages } from \"../messages/en.js\"\nimport { findPageLink } from \"../lib/link-navigation.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "sidebar: the phone sheet closes on a press on a page link, `closeOnNavigate` turns it off (#2075)",
      upstream: "  mobileDescription = messages.sidebar.mobileDescription,\n",
      ours: "  mobileDescription = messages.sidebar.mobileDescription,\n  closeOnNavigate = true,\n",
    },
    {
      reason: "sidebar: the phone sheet closes on a press on a page link, `closeOnNavigate` turns it off (#2075)",
      upstream: "  mobileDescription?: string\n}) {\n  const { isMobile, state, openMobile, setOpenMobile } = useSidebar()\n",
      ours: "  mobileDescription?: string\n  // On a phone, a press on a link to a page of this site closes the sheet; false keeps it open.\n  closeOnNavigate?: boolean\n}) {\n  const { isMobile, state, openMobile, setOpenMobile } = useSidebar()\n\n  // Bubbles after the link's own handler, so a router has started the navigation and the press is already noted for\n  // the sheet's history entry (#2035).\n  function closeOnPageLink(event: React.MouseEvent<HTMLDivElement>): void {\n    if (closeOnNavigate && findPageLink(event, window.location.href) !== null) setOpenMobile(false)\n  }\n",
    },
    {
      reason: "sidebar: the phone sheet closes on a press on a page link, `closeOnNavigate` turns it off (#2075)",
      upstream: "          <div className=\"flex h-full w-full flex-col\">{children}</div>",
      ours: "          <div className=\"flex h-full w-full flex-col\" onClick={closeOnPageLink}>\n            {children}\n          </div>",
    },
    {
      reason: "sidebar: the menu button's label (the tooltip and its positioning library) loads when a sidebar first folds to icons on a desk, so the provider leaves the wrapper",
      upstream: "      <TooltipProvider delayDuration={0}>\n",
      ours: "      <>\n",
    },
    {
      reason: "sidebar: the menu button's label (the tooltip and its positioning library) loads when a sidebar first folds to icons on a desk, so the provider leaves the wrapper",
      upstream: "      </TooltipProvider>\n",
      ours: "      </>\n",
    },
    {
      reason: "sidebar: the menu button's label (the tooltip and its positioning library) loads when a sidebar first folds to icons on a desk, so the provider leaves the wrapper",
      upstream: "  if (!tooltip) {\n    return button\n  }\n\n  if (typeof tooltip === \"string\") {\n    tooltip = {\n      children: tooltip,\n    }\n  }\n\n  return (\n    <Tooltip>\n      <TooltipTrigger asChild>{button}</TooltipTrigger>\n      <TooltipContent\n        side=\"right\"\n        align=\"center\"\n        hidden={state !== \"collapsed\" || isMobile}\n        {...tooltip}\n      />\n    </Tooltip>\n  )\n}\n\n",
      ours: "  // The label shows only beside a sidebar folded to icons on a desk. Its code (the tooltip and the library that places\n  // it) loads when a sidebar first folds, so a page whose sidebar stays open never sends it. Until it has loaded the\n  // button is drawn alone; once loaded it stays wrapped, hidden while the sidebar shows its own labels.\n  const isLabelShown = Boolean(tooltip) && state === \"collapsed\" && !isMobile\n  const SidebarMenuTooltip = useSidebarTooltip()\n  React.useEffect(() => {\n    if (isLabelShown) requestSidebarTooltip()\n  }, [isLabelShown])\n\n  if (!tooltip || SidebarMenuTooltip === null) {\n    return button\n  }\n\n  const content = typeof tooltip === \"string\" ? { children: tooltip } : tooltip\n\n  return (\n    <SidebarMenuTooltip content={{ hidden: !isLabelShown, ...content }}>\n      {button}\n    </SidebarMenuTooltip>\n  )\n}\n\n",
    },
  ],
  "skeleton": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
  ],
  "sonner": [
    {
      reason: "sonner: no `next-themes`; `theme` is a prop",
      upstream: "} from \"lucide-react\"\nimport { useTheme } from \"next-themes\"",
      ours: "} from \"lucide-react\"",
    },
    {
      reason: "sonner: no `next-themes`; `theme` is a prop",
      upstream: "const Toaster = ({ ...props }: ToasterProps) => {\n  const { theme = \"system\" } = useTheme()\n",
      ours: "// The toast stack. `theme` follows the system by default; pass the app's chosen scheme (\"light\" | \"dark\") when it\n// has a theme switch (shadcn reads it from `next-themes`, which this package does not require).\nconst Toaster = ({ theme = \"system\", ...props }: ToasterProps) => {",
    },
    {
      reason: "sonner: no `next-themes`; `theme` is a prop",
      upstream: "      theme={theme as ToasterProps[\"theme\"]}",
      ours: "      theme={theme}",
    },
    {
      reason: "sonner: the toast radius is the theme's `radius-lg`",
      upstream: "          \"--border-radius\": \"var(--radius)\",",
      ours: "          \"--border-radius\": \"var(--radius-lg)\",",
    },
  ],
  "spinner": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { en as messages } from \"../messages/en.js\"\nimport { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "copy: built-in English text from the message layer, overridable by a prop",
      upstream: "      aria-label=\"Loading\"",
      ours: "      aria-label={messages.spinner.label}",
    },
  ],
  "switch": [
    {
      reason: "imports: relative paths with `.js`, the shared thumb shadow",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"\nimport { SWITCH_THUMB_SHADOW_CLASS } from \"./switch-thumb.js\"",
    },
    {
      reason: "switch: the touch size at the `touch-target` token, 44 px, the same track drawn inside it",
      upstream: "import { Switch as SwitchPrimitive } from \"radix-ui\"\n\nfunction Switch(",
      ours: "import { Switch as SwitchPrimitive } from \"radix-ui\"\n\n// The touch size: the root is the touch target (44 × 44) and draws the same 26 × 16 track inside it, so a phone taps\n// the whole square; negative margins keep the switch's place in the layout at the track's size.\nconst TOUCH_ROOT_CLASS =\n  \"relative -mx-[calc((var(--spacing-touch-target)-26px)/2)] -my-[calc((var(--spacing-touch-target)-16px)/2)] size-touch-target justify-center data-[state=checked]:bg-transparent data-[state=unchecked]:bg-transparent focus-visible:ring-0 before:absolute before:top-1/2 before:left-1/2 before:h-4 before:w-[26px] before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:transition-all data-[state=checked]:before:bg-primary data-[state=unchecked]:before:bg-control-off focus-visible:before:ring-2 focus-visible:before:ring-ring\"\n// The thumb sits centred in the square, so it moves 5 px either side of the centre: the track's 2 px inset at each end.\nconst TOUCH_THUMB_CLASS = \"relative size-3 data-[state=checked]:translate-x-[5px] data-[state=unchecked]:-translate-x-[5px]\"\n\nfunction Switch(",
    },
    {
      reason: "switch: the touch size at the `touch-target` token, 44 px",
      upstream: "  size?: \"sm\" | \"default\"\n",
      ours: "  size?: \"sm\" | \"default\" | \"touch\"\n",
    },
    {
      reason: "switch: 26 × 16, the theme's focus ring; the touch size's classes",
      upstream: "        \"peer group/switch inline-flex shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-[1.15rem] data-[size=default]:w-8 data-[size=sm]:h-3.5 data-[size=sm]:w-6 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input dark:data-[state=unchecked]:bg-input/80\",\n        className",
      ours: "        \"peer group/switch inline-flex shrink-0 items-center rounded-full border border-transparent transition-all outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-4 data-[size=default]:w-[26px] data-[size=default]:p-0.5 data-[size=sm]:h-3.5 data-[size=sm]:w-[22px] data-[size=sm]:p-0.5 data-[state=checked]:bg-primary data-[state=unchecked]:bg-control-off\",\n        size === \"touch\" && TOUCH_ROOT_CLASS,\n        className",
    },
    {
      reason: "switch: a 12 px thumb with the shared shadow; the touch size moves it about the square's centre",
      upstream: "          \"pointer-events-none block rounded-full bg-background ring-0 transition-transform group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 data-[state=checked]:translate-x-[calc(100%-2px)] data-[state=unchecked]:translate-x-0 dark:data-[state=checked]:bg-primary-foreground dark:data-[state=unchecked]:bg-foreground\"",
      ours: "          \"pointer-events-none block rounded-full bg-background ring-0 transition-transform group-data-[size=default]/switch:size-3 group-data-[size=sm]/switch:size-2.5 data-[state=checked]:translate-x-[10px] data-[state=unchecked]:translate-x-0\",\n          SWITCH_THUMB_SHADOW_CLASS,\n          size === \"touch\" && TOUCH_THUMB_CLASS",
    },
  ],
  "table": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "table: a line under the last row too",
      upstream: "      className={cn(\"[&_tr:last-child]:border-0\", className)}",
      ours: "      className={cn(className)}",
    },
    {
      reason: "table: a 34 px header in `muted-foreground`",
      upstream: "        \"h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]\",",
      ours: "        \"h-[34px] px-2 text-left align-middle font-normal whitespace-nowrap text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]\",",
    },
  ],
  "tabs": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "tabs: the `line` variant by default",
      upstream: "      variant: \"default\",",
      ours: "      variant: \"line\",",
    },
    {
      reason: "tabs: the `line` variant by default",
      upstream: "  variant = \"default\",",
      ours: "  variant = \"line\",",
    },
    {
      reason: "tabs: the trigger in `muted-foreground` instead of `foreground/60` (WCAG AA contrast); the theme's focus ring; the active default tab outlined in `input` (`ring` when focused) on `accent/40` in dark (WCAG 1.4.11)",
      upstream: "        \"relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-sm group-data-[variant=line]/tabs-list:data-[state=active]:shadow-none dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",\n        \"group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent dark:group-data-[variant=line]/tabs-list:data-[state=active]:border-transparent dark:group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent\",\n        \"data-[state=active]:bg-background data-[state=active]:text-foreground dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 dark:data-[state=active]:text-foreground\",",
      ours: "        \"relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-muted-foreground transition-all group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-sm group-data-[variant=line]/tabs-list:data-[state=active]:shadow-none dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4\",\n        \"group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent group-data-[variant=line]/tabs-list:data-[state=active]:border-transparent dark:group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent\",\n        \"bg-clip-padding data-[state=active]:border-input data-[state=active]:bg-background data-[state=active]:text-foreground focus-visible:data-[state=active]:border-ring dark:data-[state=active]:bg-accent/40 dark:data-[state=active]:text-foreground\",",
    },
    {
      reason: "tabs: the touch size at the `touch-target` token, 44 px; the triggers take their list's size through context (#880)",
      upstream: "import { Tabs as TabsPrimitive } from \"radix-ui\"\n",
      ours: "import { Tabs as TabsPrimitive } from \"radix-ui\"\n\ntype TabsTriggerSize = \"default\" | \"touch\"\n\n// A list's size reaches its triggers through context, so a trigger's own size can win over it.\nconst TabsTriggerSizeContext = React.createContext<TabsTriggerSize>(\"default\")\n",
    },
    {
      reason: "tabs: the touch size at the `touch-target` token, 44 px; the triggers take their list's size through context (#880)",
      upstream: "      },\n    },",
      ours: "      },\n      size: {\n        default: \"\",\n        // The triggers set the height: a fixed one would cap them at 35 px.\n        touch: \"group-data-[orientation=horizontal]/tabs:h-auto\",\n      },\n    },",
    },
    {
      reason: "tabs: the touch size at the `touch-target` token, 44 px; the triggers take their list's size through context (#880)",
      upstream: "      variant: \"line\",\n    },",
      ours: "      variant: \"line\",\n      size: \"default\",\n    },",
    },
    {
      reason: "tabs: the touch size at the `touch-target` token, 44 px; the triggers take their list's size through context (#880)",
      upstream: "  variant = \"line\",\n  ...props",
      ours: "  variant = \"line\",\n  size = \"default\",\n  ...props",
    },
    {
      reason: "tabs: the touch size at the `touch-target` token, 44 px; the triggers take their list's size through context (#880)",
      upstream: "    <TabsPrimitive.List\n      data-slot=\"tabs-list\"\n      data-variant={variant}\n      className={cn(tabsListVariants({ variant }), className)}\n      {...props}\n    />",
      ours: "    <TabsTriggerSizeContext.Provider value={size ?? \"default\"}>\n      <TabsPrimitive.List\n        data-slot=\"tabs-list\"\n        data-variant={variant}\n        className={cn(tabsListVariants({ variant, size }), className)}\n        {...props}\n      />\n    </TabsTriggerSizeContext.Provider>",
    },
    {
      reason: "tabs: the touch size at the `touch-target` token, 44 px; the triggers take their list's size through context (#880)",
      upstream: "  ...props\n}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {",
      ours: "  size,\n  ...props\n}: React.ComponentProps<typeof TabsPrimitive.Trigger> & {\n  size?: TabsTriggerSize\n}) {\n  const listSize = React.useContext(TabsTriggerSizeContext)\n",
    },
    {
      reason: "tabs: the touch size at the `touch-target` token, 44 px; the triggers take their list's size through context (#880)",
      upstream: "        \"after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-[orientation=horizontal]/tabs:after:inset-x-0 group-data-[orientation=horizontal]/tabs:after:bottom-[-5px] group-data-[orientation=horizontal]/tabs:after:h-0.5 group-data-[orientation=vertical]/tabs:after:inset-y-0 group-data-[orientation=vertical]/tabs:after:-right-1 group-data-[orientation=vertical]/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-[state=active]:after:opacity-100\",\n        className",
      ours: "        \"after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-[orientation=horizontal]/tabs:after:inset-x-0 group-data-[orientation=horizontal]/tabs:after:bottom-[-5px] group-data-[orientation=horizontal]/tabs:after:h-0.5 group-data-[orientation=vertical]/tabs:after:inset-y-0 group-data-[orientation=vertical]/tabs:after:-right-1 group-data-[orientation=vertical]/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-[state=active]:after:opacity-100\",\n        (size ?? listSize) === \"touch\" && \"min-h-touch-target min-w-touch-target\",\n        className",
    },
    {
      reason: "tabs: a scrollable list that keeps to its container and centres the active tab (#908)",
      upstream: "        \"group/tabs flex gap-2 data-[orientation=horizontal]:flex-col\",",
      ours: "        \"group/tabs flex gap-2 data-[orientation=horizontal]:flex-col has-data-[scrollable=true]:min-w-0\",",
    },
    {
      reason: "tabs: a scrollable list that keeps to its container and centres the active tab (#908)",
      upstream: "      },\n    },",
      ours: "      },\n      // Keeps to its container's width and scrolls sideways; the line variant keeps room for the active underline.\n      scrollable: {\n        false: \"\",\n        true: \"relative w-full max-w-full min-w-0 justify-start overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:thin] group-data-[orientation=horizontal]/tabs:h-auto data-[variant=line]:pb-1.5 *:flex-none\",\n      },\n    },",
    },
    {
      reason: "tabs: a scrollable list that keeps to its container and centres the active tab (#908)",
      upstream: "      size: \"default\",",
      ours: "      size: \"default\",\n      scrollable: false,",
    },
    {
      reason: "tabs: a scrollable list that keeps to its container and centres the active tab (#908)",
      upstream: "  }\n)\n",
      ours: "  }\n)\n\n// Scrolls a scrollable list so its active trigger sits in the middle, now and whenever the active tab changes.\nfunction useCentredActiveTrigger(list: React.RefObject<HTMLDivElement | null>, isScrollable: boolean) {\n  React.useEffect(() => {\n    const element = list.current\n    if (!isScrollable || element === null) return\n    const centreActiveTrigger = () => {\n      const active = element.querySelector<HTMLElement>('[data-slot=\"tabs-trigger\"][data-state=\"active\"]')\n      if (active === null) return\n      element.scrollLeft = active.offsetLeft - (element.clientWidth - active.offsetWidth) / 2\n    }\n    centreActiveTrigger()\n    const observer = new MutationObserver(centreActiveTrigger)\n    observer.observe(element, { subtree: true, attributeFilter: [\"data-state\"] })\n    return () => observer.disconnect()\n  }, [list, isScrollable])\n}\n",
    },
    {
      reason: "tabs: a scrollable list that keeps to its container and centres the active tab (#908)",
      upstream: "  size = \"default\",",
      ours: "  size = \"default\",\n  scrollable = false,\n  ref,",
    },
    {
      reason: "tabs: a scrollable list that keeps to its container and centres the active tab (#908)",
      upstream: "  VariantProps<typeof tabsListVariants>) {",
      ours: "  VariantProps<typeof tabsListVariants>) {\n  const listRef = React.useRef<HTMLDivElement | null>(null)\n  const setListRef = React.useCallback(\n    (node: HTMLDivElement | null) => {\n      listRef.current = node\n      if (typeof ref === \"function\") ref(node)\n      else if (ref) ref.current = node\n    },\n    [ref]\n  )\n  useCentredActiveTrigger(listRef, scrollable === true)\n",
    },
    {
      reason: "tabs: a scrollable list that keeps to its container and centres the active tab (#908)",
      upstream: "        className={cn(tabsListVariants({ variant, size }), className)}",
      ours: "        data-scrollable={scrollable === true ? \"true\" : undefined}\n        ref={setListRef}\n        className={cn(tabsListVariants({ variant, size, scrollable }), className)}",
    },
    {
      reason: "tabs: the class builder lives in the plain module `tabs-variants.ts`, so a Server Component can call it (#1008)",
      upstream: "import { cva, type VariantProps } from \"class-variance-authority\"\nimport { cn } from \"../lib/utils.js\"\n",
      ours: "import type { VariantProps } from \"class-variance-authority\"\nimport { cn } from \"../lib/utils.js\"\nimport { tabsListVariants } from \"./tabs-variants.js\"\n",
    },
    {
      reason: "tabs: the class builder lives in the plain module `tabs-variants.ts`, so a Server Component can call it (#1008)",
      upstream: "const tabsListVariants = cva(\n  \"group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-[orientation=horizontal]/tabs:h-9 group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col data-[variant=line]:rounded-none\",\n  {\n    variants: {\n      variant: {\n        default: \"bg-muted\",\n        line: \"gap-1 bg-transparent\",\n      },\n      size: {\n        default: \"\",\n        // The triggers set the height: a fixed one would cap them at 35 px.\n        touch: \"group-data-[orientation=horizontal]/tabs:h-auto\",\n      },\n      // Keeps to its container's width and scrolls sideways; the line variant keeps room for the active underline.\n      scrollable: {\n        false: \"\",\n        true: \"relative w-full max-w-full min-w-0 justify-start overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:thin] group-data-[orientation=horizontal]/tabs:h-auto data-[variant=line]:pb-1.5 *:flex-none\",\n      },\n    },\n    defaultVariants: {\n      variant: \"line\",\n      size: \"default\",\n      scrollable: false,\n    },\n  }\n)\n\n",
      ours: "",
    },
    {
      reason: "tabs: the class builder lives in the plain module `tabs-variants.ts`, so a Server Component can call it (#1008)",
      upstream: "export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }",
      ours: "export { Tabs, TabsList, TabsTrigger, TabsContent }",
    },
  ],
  "textarea": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "field: 28 px high, grey `field` background, no shadow, the theme's focus ring",
      upstream: "        \"flex field-sizing-content min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40\",",
      ours: "        \"flex field-sizing-content min-h-16 w-full rounded-md border border-input bg-field px-2.5 py-1.5 text-base transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:ring-destructive/40\",",
    },
  ],
  "tooltip": [
    {
      reason: "imports: relative paths with `.js` under NodeNext, `cn` from the theme",
      upstream: "import { cn } from \"cn\"",
      ours: "import { cn } from \"../lib/utils.js\"",
    },
    {
      reason: "tooltip: dark `tooltip` token, radius 4, medium weight",
      upstream: "          \"z-50 w-fit origin-(--radix-tooltip-content-transform-origin) animate-in rounded-md bg-foreground px-3 py-1.5 text-xs text-balance text-background fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95\",",
      ours: "          \"z-50 w-fit origin-(--radix-tooltip-content-transform-origin) animate-in rounded-sm bg-tooltip px-2 py-1 text-xs font-medium text-balance text-tooltip-foreground fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95\",",
    },
    {
      reason: "tooltip: no arrow",
      upstream: "        {children}\n        <TooltipPrimitive.Arrow className=\"z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground\" />",
      ours: "        {children}",
    },
    {
      reason: "tooltip: a `Tooltip` with no `TooltipProvider` of the theme above it provides for itself, since the sidebar no longer puts one around the app",
      upstream: "function TooltipProvider({\n  delayDuration = 0,\n  ...props\n}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {\n  return (\n    <TooltipPrimitive.Provider\n      data-slot=\"tooltip-provider\"\n      delayDuration={delayDuration}\n      {...props}\n    />\n  )\n}",
      ours: "// Whether a `TooltipProvider` of the theme is above: a `Tooltip` without one provides for itself.\nconst TooltipProviderContext = React.createContext(false)\n\nfunction TooltipProvider({\n  delayDuration = 0,\n  ...props\n}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {\n  return (\n    <TooltipProviderContext.Provider value={true}>\n      <TooltipPrimitive.Provider\n        data-slot=\"tooltip-provider\"\n        delayDuration={delayDuration}\n        {...props}\n      />\n    </TooltipProviderContext.Provider>\n  )\n}",
    },
    {
      reason: "tooltip: a `Tooltip` with no `TooltipProvider` of the theme above it provides for itself, since the sidebar no longer puts one around the app",
      upstream: "function Tooltip({\n  ...props\n}: React.ComponentProps<typeof TooltipPrimitive.Root>) {\n  return <TooltipPrimitive.Root data-slot=\"tooltip\" {...props} />\n}",
      ours: "// A `Tooltip` under a `TooltipProvider` uses it (its delay included). One without a provider gets the theme's\n// default one, so it works anywhere: the sidebar no longer puts a provider around the app (0.69.0).\nfunction Tooltip({\n  ...props\n}: React.ComponentProps<typeof TooltipPrimitive.Root>) {\n  const hasProvider = React.useContext(TooltipProviderContext)\n  const root = <TooltipPrimitive.Root data-slot=\"tooltip\" {...props} />\n  return hasProvider ? root : <TooltipProvider>{root}</TooltipProvider>\n}",
    },
  ],
};
