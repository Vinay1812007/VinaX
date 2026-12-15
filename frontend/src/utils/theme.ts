export type ResolvedTheme = 'dark' | 'light';

/** 1.15.1 — System follows the device's light/dark setting. Pure. */
export function resolveTheme(pref: unknown, systemPrefersDark: boolean): ResolvedTheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return systemPrefersDark ? 'dark' : 'light';
}

// ---------------------------------------------------------------------------
// The look. One, "Simple" (styles/templates/simple.css, 2026-12-15): pure
// black by night, white by day, no glass. html[data-template] stays as the
// hook the look's stylesheet is written against (README.md › The look).
// ---------------------------------------------------------------------------

export const LOOK = 'simple';

/** The page canvas (= the look's --ink-950) per theme. The pre-paint script
 *  in index.html carries the same two colours: keep in sync (theme.test.ts). */
export const CANVAS: Readonly<Record<ResolvedTheme, string>> = { dark: '#000000', light: '#ffffff' };

/** Apply the theme class, the look and the browser chrome colour. Idempotent.
 * Mirrored by the inline pre-paint script in index.html — keep in sync. */
export function applyThemeClasses(root: HTMLElement = document.documentElement, theme: ResolvedTheme = 'dark'): void {
  root.classList.remove('amoled');
  root.classList.toggle('light', theme === 'light');
  root.classList.toggle('dark', theme === 'dark');
  root.dataset.template = LOOK;
  root.style.background = CANVAS[theme];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CANVAS[theme]);
}
