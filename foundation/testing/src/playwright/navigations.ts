import type { Page } from "@playwright/test";

/** The page methods that load a document, which the trackers of this package wrap. */
export const NAVIGATIONS = ["goto", "reload", "goBack", "goForward"] as const;
export type Navigation = (typeof NAVIGATIONS)[number];

type NavigationMethod = (...args: unknown[]) => Promise<unknown>;

/** Runs around one navigation: gets the navigation's name, its arguments and the call of the method it wraps. */
export type NavigationAround = (navigation: Navigation, args: unknown[], navigate: () => Promise<unknown>) => Promise<unknown>;

interface PageLayers {
  /** The arounds in the order they were added; the last added runs outermost. */
  arounds: NavigationAround[];
  /** What the page had as own navigation properties before the first layer, put back after the last. */
  shadowed: Map<Navigation, PropertyDescriptor | undefined>;
}

const LAYERS = new WeakMap<Page, PageLayers>();

/**
 * Shadows the navigations of one page with `around` and returns the call that undoes it. Every tracker adds a layer
 * to one wrapper per page: the layer added last runs outermost, and a layer can be removed in any order. After the
 * last one the page gets back what it had before.
 */
export function wrapNavigations(page: Page, around: NavigationAround): () => void {
  let layers = LAYERS.get(page);
  if (!layers) {
    layers = { arounds: [], shadowed: new Map() };
    LAYERS.set(page, layers);
    installDispatchers(page, layers);
  }
  layers.arounds.push(around);
  const owner = layers;
  return () => {
    const index = owner.arounds.indexOf(around);
    if (index === -1) return;
    owner.arounds.splice(index, 1);
    if (owner.arounds.length > 0) return;
    LAYERS.delete(page);
    for (const [navigation, descriptor] of owner.shadowed) {
      if (descriptor) Object.defineProperty(page, navigation, descriptor);
      else Reflect.deleteProperty(page, navigation);
    }
  };
}

function installDispatchers(page: Page, layers: PageLayers): void {
  for (const navigation of NAVIGATIONS) {
    layers.shadowed.set(navigation, Object.getOwnPropertyDescriptor(page, navigation));
    const original = Reflect.get(page, navigation) as NavigationMethod;
    const dispatch = (...args: unknown[]): Promise<unknown> => {
      const arounds = [...layers.arounds].reverse();
      const run = (depth: number): Promise<unknown> => {
        const around = arounds[depth];
        if (!around) return Reflect.apply<Page, unknown[], Promise<unknown>>(original, page, args);
        return around(navigation, args, () => run(depth + 1));
      };
      return run(0);
    };
    Object.defineProperty(page, navigation, { value: dispatch, configurable: true, writable: true });
  }
}
