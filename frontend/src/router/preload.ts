import { createElement, lazy, type ComponentType } from 'react';

/**
 * A lazy page that can be fetched ahead and then renders straight away
 * (2026-12-15 liquid glass brief). React.lazy suspends on its first render
 * even when the chunk is already in, which costs a blank frame and loses a
 * shared-element morph (a tile's cover into the album page's header). Once
 * `preload()` has the module, the page renders without suspending.
 */
export type PreloadablePage = ComponentType & { preload: () => Promise<unknown> };

export function preloadable(factory: () => Promise<{ default: ComponentType }>): PreloadablePage {
  let loaded: ComponentType | null = null;
  let pending: Promise<ComponentType> | null = null;
  const load = (): Promise<ComponentType> => {
    pending ??= factory().then((m) => (loaded = m.default));
    return pending;
  };
  const Lazy = lazy(() => load().then((c) => ({ default: c })));
  const Page = (() => createElement(loaded ?? Lazy)) as unknown as PreloadablePage;
  Page.preload = () => load().catch(() => undefined);
  return Page;
}

/** Detail pages a tile can open, by path prefix. The router registers them. */
const byPrefix = new Map<string, PreloadablePage>();

export function registerPreload(prefix: string, page: PreloadablePage): PreloadablePage {
  byPrefix.set(prefix, page);
  return page;
}

/** Fetch the page a link goes to (on hover, focus or the first touch), if it is one of the registered detail pages. */
export function preloadRoute(to: string): void {
  for (const [prefix, page] of byPrefix) {
    if (to.startsWith(prefix)) {
      void page.preload();
      // Its first data too (on demand: the prefetcher is its own chunk).
      void import('./prefetchData').then((d) => d.prefetchDetail(to)).catch(() => undefined);
      return;
    }
  }
}
