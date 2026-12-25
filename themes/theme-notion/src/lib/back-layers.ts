"use client"

import * as React from "react"

// The key an open window's history entry carries, next to the router's own keys.
export const BACK_LAYER_KEY = "__sftBackLayer"

// What the stack needs of the browser: the History API and a `popstate` subscription.
export interface BackLayersEnvironment {
  readonly history: Pick<History, "state" | "pushState" | "go">
  readonly onPopState: (listener: (event: { readonly state: unknown }) => void) => void
}

interface Layer {
  readonly token: string
  readonly close: () => void
  // How many windows hold this one: a window opened inside another one's content sits above it.
  readonly depth: number
  // Its entry is pushed, or its push waits in the queue, ahead of any later operation.
  isScheduled: boolean
}

// A history operation, run in order; one that calls `go()` holds the rest until its `popstate` arrives.
type Operation =
  | { readonly kind: "push"; readonly token: string }
  | { readonly kind: "back"; readonly topToken: string; readonly count: number }

export interface BackLayers {
  // Gives an open window a history entry, pushed once the opening commit is done; returns its token.
  readonly open: (close: () => void, depth?: number) => string
  // Forgets a window closed another way (and every window above it), going back over their entries.
  readonly release: (token: string) => void
}

function readToken(state: unknown): string | null {
  if (state === null || typeof state !== "object") return null
  const value = (state as Record<string, unknown>)[BACK_LAYER_KEY]
  return typeof value === "string" ? value : null
}

// The stack of open windows of one page. `layers` is the model of the entries they own, bottom first: a window enters
// it when it opens and leaves when it closes, whether its history operation already ran or still waits in the queue.
export function createBackLayers(environment: BackLayersEnvironment): BackLayers {
  const layers: Layer[] = []
  const queue: Operation[] = []
  let pendingPops = 0
  let nextToken = 0
  let isPushPlanned = false

  function run(operation: Operation): void {
    const { history } = environment
    if (operation.kind === "push") {
      const state: unknown = history.state
      const base = state !== null && typeof state === "object" ? (state as Record<string, unknown>) : {}
      history.pushState({ ...base, [BACK_LAYER_KEY]: operation.token }, "")
      return
    }
    // After a route change the window's entry is no longer the current one: going back would undo the navigation.
    if (readToken(history.state) !== operation.topToken) return
    pendingPops += 1
    history.go(-operation.count)
  }

  function flush(): void {
    while (pendingPops === 0 && queue.length > 0) {
      const operation = queue.shift()
      if (operation !== undefined) run(operation)
    }
  }

  function schedule(operation: Operation): void {
    queue.push(operation)
    flush()
  }

  function closeAbove(count: number): void {
    const closed = layers.splice(count)
    for (const layer of closed.reverse()) layer.close()
  }

  environment.onPopState((event) => {
    if (pendingPops > 0) {
      pendingPops -= 1
      flush()
      return
    }
    // The user went back (or forward) by themselves: every window above the entry they landed on closes, top first.
    const token = readToken(event.state)
    const kept = token === null ? 0 : layers.findIndex((layer) => layer.token === token) + 1
    closeAbove(kept)
  })

  // React runs a child's effects before its parent's, so a dialog and the confirmation inside it, opened in one commit,
  // open child first. The pushes wait for the end of the commit and follow the model's order, which sorts by depth.
  function planPushes(): void {
    if (isPushPlanned) return
    isPushPlanned = true
    queueMicrotask(() => {
      isPushPlanned = false
      for (const layer of layers) {
        if (layer.isScheduled) continue
        layer.isScheduled = true
        schedule({ kind: "push", token: layer.token })
      }
    })
  }

  return {
    open(close, depth = 0) {
      nextToken += 1
      const token = `${Date.now().toString(36)}-${nextToken}`
      // Above every open window that holds it or sits beside it; below its own windows opened in the same commit.
      let position = layers.length
      while (position > 0 && (layers[position - 1]?.depth ?? 0) > depth) position -= 1
      layers.splice(position, 0, { token, close, depth, isScheduled: false })
      planPushes()
      return token
    },
    release(token) {
      const index = layers.findIndex((layer) => layer.token === token)
      if (index === -1) return
      const removed = layers.splice(index)
      for (const layer of removed.slice(1).reverse()) layer.close()
      const scheduled = removed.filter((layer) => layer.isScheduled)
      const top = scheduled[scheduled.length - 1]
      if (top === undefined) return
      schedule({ kind: "back", topToken: top.token, count: scheduled.length })
    },
  }
}

let pageLayers: BackLayers | null = null

function getPageLayers(): BackLayers {
  if (pageLayers === null) {
    pageLayers = createBackLayers({
      history: window.history,
      onPopState: (listener) => window.addEventListener("popstate", listener),
    })
  }
  return pageLayers
}

// How many windows hold the one being rendered; each window root adds one for its content.
export const BackLayerDepthContext = React.createContext(0)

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
