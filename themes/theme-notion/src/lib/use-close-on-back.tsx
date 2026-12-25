"use client"

import * as React from "react"

import { createBackLayers, type BackLayers } from "./back-layers.js"

let pageLayers: BackLayers | null = null

// A click that a router turns into a navigation: the main button, no modifier key, on a link to a page of this origin
// that opens in this tab.
function isLinkNavigation(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false
  const target = event.target
  if (!(target instanceof Element)) return false
  const link = target.closest("a[href]")
  if (link === null || link.hasAttribute("download")) return false
  const opensIn = link.getAttribute("target")
  if (opensIn !== null && opensIn !== "" && opensIn !== "_self") return false
  return new URL(link.getAttribute("href") ?? "", window.location.href).origin === window.location.origin
}

function getPageLayers(): BackLayers {
  if (pageLayers === null) {
    const layers = createBackLayers({
      history: window.history,
      onPopState: (listener) => window.addEventListener("popstate", listener),
    })
    // In the capture phase, before the link's own handler closes its window and starts the navigation.
    document.addEventListener(
      "click",
      (event) => {
        if (isLinkNavigation(event)) layers.noteLinkNavigation()
      },
      true
    )
    pageLayers = layers
  }
  return pageLayers
}

// How many windows hold the one being rendered; each window root adds one for its content.
const BackLayerDepthContext = React.createContext(0)

// Wraps a window root, so a window opened inside its content sits one level above it.
export function BackLayerScope({ children }: { children: React.ReactNode }) {
  const depth = React.useContext(BackLayerDepthContext)
  return <BackLayerDepthContext.Provider value={depth + 1}>{children}</BackLayerDepthContext.Provider>
}

// While `isOpen`, the window owns one history entry: the back gesture or button calls `onClose` instead of leaving the
// page, and a window closed another way goes back over its entry, so no extra back step is left behind.
export function useCloseOnBack(isOpen: boolean, onClose: () => void, isEnabled = true): void {
  const depth = React.useContext(BackLayerDepthContext)
  const onCloseRef = React.useRef(onClose)
  React.useEffect(() => {
    onCloseRef.current = onClose
  })
  React.useEffect(() => {
    if (!isOpen || !isEnabled) return
    const layers = getPageLayers()
    const token = layers.open(() => onCloseRef.current(), depth)
    return () => layers.release(token)
  }, [isOpen, isEnabled, depth])
}

// Returns `afterWindowClose(next)`: called together with closing a window, it runs `next` (a route change, a history
// entry of the app's own) once the window has gone back over its entry, so `next` lands on the page's entry and no
// extra back step is left. Without a window closing it runs right after the render.
export function useAfterWindowClose(): (next: () => void) => void {
  const [queued, setQueued] = React.useState<ReadonlyArray<() => void>>([])
  React.useEffect(() => {
    if (queued.length === 0) return
    // Passive effects run after every cleanup of the commit, so the closing window's going back is already queued.
    const layers = getPageLayers()
    for (const next of queued) layers.afterHistory(next)
    setQueued([])
  }, [queued])
  return React.useCallback((next: () => void) => setQueued((current) => [...current, next]), [])
}

// The open state of a window root, controlled (`open`) or not (`defaultOpen`), with the setter that reports it.
export function useWindowOpenState(options: {
  open: boolean | undefined
  defaultOpen: boolean | undefined
  onOpenChange: ((isOpen: boolean) => void) | undefined
}): readonly [boolean, (isOpen: boolean) => void] {
  const { open, defaultOpen, onOpenChange } = options
  const [uncontrolled, setUncontrolled] = React.useState(defaultOpen ?? false)
  const isOpen = open ?? uncontrolled
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (open === undefined) setUncontrolled(next)
      onOpenChange?.(next)
    },
    [open, onOpenChange]
  )
  return [isOpen, setOpen] as const
}
