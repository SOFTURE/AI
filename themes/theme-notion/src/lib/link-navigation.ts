// What a click needs to be read as a link's navigation: the event's buttons and keys, and its target.
export interface LinkClick {
  readonly button: number
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly target: EventTarget | null
}

// The same-origin page link a plain click opens in this tab: the main button, no modifier key, a link without
// `download` whose target is this tab. Null for any other click.
export function findPageLink(click: LinkClick, currentHref: string): URL | null {
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return null
  const { target } = click
  if (typeof Element === "undefined" || !(target instanceof Element)) return null
  const link = target.closest("a[href]")
  if (link === null || link.hasAttribute("download")) return null
  const opensIn = link.getAttribute("target")
  if (opensIn !== null && opensIn !== "" && opensIn !== "_self") return null
  const url = new URL(link.getAttribute("href") ?? "", currentHref)
  return url.origin === new URL(currentHref).origin ? url : null
}

// A click that a router turns into a new history entry: a page link to another address. A link to the address already
// shown (hash included) gets no entry of its own: the router replaces the current one, or the app prevents the click.
export function isLinkNavigation(click: LinkClick, currentHref: string): boolean {
  const url = findPageLink(click, currentHref)
  return url !== null && url.href !== new URL(currentHref).href
}
