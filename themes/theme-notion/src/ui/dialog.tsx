"use client"

import * as React from "react"
import { en as messages } from "../messages/en.js"
import { BackLayerDepthContext, useCloseOnBack, useWindowOpenState } from "../lib/back-layers.js"
import { withFirstFieldFocus } from "../lib/focus-first-field.js"
import { cn } from "../lib/utils.js"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "./button.js"

function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  closeOnBack = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root> & {
  // The back gesture or button closes this window (the top one first) instead of leaving the page, and closing it
  // another way leaves no extra back step. `false` for a window whose app keeps its own history entry.
  closeOnBack?: boolean
}) {
  const [isOpen, setOpen] = useWindowOpenState({ open, defaultOpen, onOpenChange })
  useCloseOnBack(isOpen, () => setOpen(false), closeOnBack)
  const depth = React.useContext(BackLayerDepthContext)
  return (
    <BackLayerDepthContext.Provider value={depth + 1}>
      <DialogPrimitive.Root data-slot="dialog" open={isOpen} onOpenChange={setOpen} {...props} />
    </BackLayerDepthContext.Provider>
  )
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-overlay duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeLabel = messages.dialog.close,
  closeButtonSize = "default",
  size = "default",
  onOpenAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  // The close button's hidden text, from the app's message layer.
  closeLabel?: string
  // `touch` draws the close button 44 x 44, centred on the same icon.
  closeButtonSize?: "default" | "touch"
  // `wide` is half the viewport from `lg`, `max-w-lg` below it.
  // `lg` is the standard popup: a quarter of the viewport free on every side from `lg`, its content scrolling.
  // `sm` is a small popup for little data, narrower than the default.
  // `form` is a create or edit form: `max-w-2xl` from `md`, its height by content, scrolling inside on a short screen.
  // `full` covers the whole window: a column at the top that scrolls inside, its footer at the bottom, the safe-area
  // insets kept clear by transparent borders so the sticky header, footer and close button keep their offsets.
  // `inset` is `full` below `lg` and, from `lg`, a rounded popup with a fifth of the window free on every side.
  size?: "sm" | "default" | "wide" | "lg" | "form" | "full" | "inset"
}) {
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        onOpenAutoFocus={withFirstFieldFocus(onOpenAutoFocus)}
        className={cn(
          "fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-xl bg-popover p-6 text-popover-foreground shadow-dialog duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:max-w-lg",
          size === "wide" && "lg:max-w-1/2",
          size === "lg" &&
            "flex h-[calc(100dvh-2rem)] flex-col overflow-y-auto sm:h-3/4 sm:max-w-3/4 lg:h-1/2 lg:min-h-96 lg:max-w-1/2",
          size === "sm" && "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md",
          size === "form" && "max-h-[calc(100dvh-2rem)] overflow-y-auto md:max-w-2xl",
          (size === "full" || size === "inset") &&
            "top-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-transparent border-t-[length:env(safe-area-inset-top)] border-r-[length:env(safe-area-inset-right)] border-b-[length:env(safe-area-inset-bottom)] border-l-[length:env(safe-area-inset-left)] sm:max-w-none [&>[data-slot=dialog-footer]]:mt-auto",
          size === "inset" && "lg:inset-[20%] lg:h-auto lg:max-h-none lg:w-auto lg:rounded-xl",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className={cn(
              "absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
              closeButtonSize === "touch" &&
                "top-0.5 right-0.5 inline-flex size-touch-target items-center justify-center rounded-md",
              // Above a sticky header: sticky in the header's grid cell, or first in the `lg` column with its gap cancelled.
              "peer-data-[sticky=true]/dialog-header:sticky peer-data-[sticky=true]/dialog-header:z-20 peer-data-[sticky=true]/dialog-header:col-start-1 peer-data-[sticky=true]/dialog-header:row-start-1 peer-data-[sticky=true]/dialog-header:order-first peer-data-[sticky=true]/dialog-header:self-start peer-data-[sticky=true]/dialog-header:ml-auto peer-data-[sticky=true]/dialog-header:right-auto",
              closeButtonSize === "touch"
                ? "peer-data-[sticky=true]/dialog-header:-top-[1.375rem] peer-data-[sticky=true]/dialog-header:-mt-[1.375rem] peer-data-[sticky=true]/dialog-header:-mr-[1.375rem] peer-data-[sticky=true]/dialog-header:-mb-[2.375rem]"
                : "peer-data-[sticky=true]/dialog-header:-top-2 peer-data-[sticky=true]/dialog-header:-mt-2 peer-data-[sticky=true]/dialog-header:-mr-2 peer-data-[sticky=true]/dialog-header:-mb-6 peer-data-[sticky=true]/dialog-header:h-4"
            )}
          >
            <XIcon />
            <span className="sr-only">{closeLabel}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({
  className,
  sticky = false,
  ...props
}: React.ComponentProps<"div"> & {
  // Keeps the header at the top edge of a scrolling dialog, over the content's `p-6`, the close button above it.
  sticky?: boolean
}) {
  return (
    <div
      data-slot="dialog-header"
      data-sticky={sticky ? "true" : undefined}
      className={cn(
        "flex flex-col gap-2 text-center sm:text-left",
        sticky &&
          "peer/dialog-header sticky -top-6 z-10 col-start-1 row-start-1 -mx-6 -mt-6 border-b border-border bg-popover px-6 py-4 pr-12",
        className
      )}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  closeLabel = messages.dialog.close,
  sticky = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
  // The close button's text, from the app's message layer.
  closeLabel?: string
  // Keeps the footer at the bottom edge of a scrolling dialog, over the content's `p-6`.
  sticky?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      data-sticky={sticky ? "true" : undefined}
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        sticky &&
          "sticky -bottom-6 -mx-6 -mb-6 border-t border-border bg-popover px-6 py-4",
        className
      )}
      {...props}
    >
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">{closeLabel}</Button>
        </DialogPrimitive.Close>
      )}
      {children}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
