import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { BUTTON_CLASS } from "../component-classes.js"
import { cn } from "../lib/utils.js"
import { Slot } from "radix-ui"

// The look lives in the theme's component classes (`component-classes.ts`): a button renders three short classes.
const buttonVariants = cva(BUTTON_CLASS.root, {
  variants: {
    variant: {
      default: BUTTON_CLASS.variant.default,
      destructive: BUTTON_CLASS.variant.destructive,
      outline: BUTTON_CLASS.variant.outline,
      secondary: BUTTON_CLASS.variant.secondary,
      ghost: BUTTON_CLASS.variant.ghost,
      link: BUTTON_CLASS.variant.link,
      floating: BUTTON_CLASS.variant.floating,
    },
    size: {
      default: BUTTON_CLASS.size.default,
      xs: BUTTON_CLASS.size.xs,
      sm: BUTTON_CLASS.size.sm,
      lg: BUTTON_CLASS.size.lg,
      icon: BUTTON_CLASS.size.icon,
      "icon-xs": BUTTON_CLASS.size["icon-xs"],
      "icon-sm": BUTTON_CLASS.size["icon-sm"],
      "icon-lg": BUTTON_CLASS.size["icon-lg"],
      touch: BUTTON_CLASS.size.touch,
      "icon-touch": BUTTON_CLASS.size["icon-touch"],
      "touch-compact": BUTTON_CLASS.size["touch-compact"],
      "icon-touch-compact": BUTTON_CLASS.size["icon-touch-compact"],
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
})

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
