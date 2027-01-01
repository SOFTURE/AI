import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { BADGE_CLASS, type BadgeColor } from "../component-classes.js"
import { cn } from "../lib/utils.js"
import { Slot } from "radix-ui"

// The look lives in the theme's component classes (`component-classes.ts`): a badge renders a few short classes.
const COLORS = Object.keys(BADGE_CLASS.color) as BadgeColor[]

// Every variant a palette colour applies to: all but destructive.
const COLORED_VARIANTS = ["default", "secondary", "outline", "ghost", "link", "tag"] as const

const badgeVariants = cva(BADGE_CLASS.root, {
  variants: {
    variant: {
      default: BADGE_CLASS.variant.default,
      secondary: BADGE_CLASS.variant.secondary,
      destructive: BADGE_CLASS.variant.destructive,
      outline: BADGE_CLASS.variant.outline,
      ghost: BADGE_CLASS.variant.ghost,
      link: BADGE_CLASS.variant.link,
      tag: BADGE_CLASS.variant.tag,
    },
    color: {
      none: "",
      default: "",
      gray: "",
      brown: "",
      orange: "",
      yellow: "",
      green: "",
      blue: "",
      purple: "",
      pink: "",
      red: "",
    },
  },
  // A destructive badge keeps its own fill and text whatever its colour.
  compoundVariants: COLORS.map((color) => ({
    variant: [...COLORED_VARIANTS],
    color,
    className: BADGE_CLASS.color[color],
  })),
  defaultVariants: {
    variant: "default",
    color: "none",
  },
})

function Badge({
  className,
  variant = "default",
  color,
  wrap = false,
  asChild = false,
  ...props
}: Omit<React.ComponentProps<"span">, "color"> &
  VariantProps<typeof badgeVariants> & {
    asChild?: boolean
    /** Wrap the text on more lines in a narrow container instead of clipping it on one line. */
    wrap?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      data-color={color === "none" ? undefined : (color ?? undefined)}
      data-wrap={wrap || undefined}
      className={cn(badgeVariants({ variant, color }), wrap && BADGE_CLASS.wrap, className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
