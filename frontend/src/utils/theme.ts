export type ResolvedTheme = 'dark' | 'light';

/** 1.15.1 — System follows the device's light/dark setting. Pure. */
export function resolveTheme(pref: unknown, systemPrefersDark: boolean): ResolvedTheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return systemPrefersDark ? 'dark' : 'light';
}

// ---------------------------------------------------------------------------
// The look. One, "Liquid glass" (styles/templates/liquid.css and light.css),
// in Ink (dark) and Pearl (light) since the 2026-12-15 brief. The choice of app styles (1.25–1.27) and
// everything that went with it is gone; html[data-template] stays as the hook
// the look's stylesheets are written against (README.md › The look).
// ---------------------------------------------------------------------------

export const LOOK = 'liquid';

/** The page canvas (= the look's --ink-950, the window behind the panels) per
 *  theme. The pre-paint script in index.html carries the same two colours:
 *  keep in sync (asserted in theme.test.ts). */
export const CANVAS: Readonly<Record<ResolvedTheme, string>> = { dark: '#0b0b12', light: '#f4f1ec' };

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

// ---------------------------------------------------------------------------
// Adjustable glass (Settings → Glass effect). Lives here rather than in its
// own module: theme.ts is already in the first-load graph, and the first-load
// budget (scripts/check-bundle-size.mjs) has little room for another wrapper.
// Keep the formula in sync with the pre-paint script in index.html.
// ---------------------------------------------------------------------------

export const GLASS_DEFAULT = 40;
export const BLUR_DEFAULT = 40;

/** Map the 0–100 setting to --glass-alpha: 0 = classic solid (1.0), 100 =
 *  deepest glass (0.45) — never fully transparent, text needs its frost. */
export function glassAlpha(level: number): number {
  const safe = Number.isFinite(level) ? level : GLASS_DEFAULT;
  const l = Math.min(100, Math.max(0, Math.round(safe)));
  return Math.round((1 - 0.55 * (l / 100)) * 1000) / 1000;
}

/** Map the 0–100 blur setting to --glass-blur-boost (0..1) — independent
 *  from alpha so users can pick "sharp glass" or "hazy solid" freely. */
export function blurBoost(level: number): number {
  const safe = Number.isFinite(level) ? level : BLUR_DEFAULT;
  const l = Math.min(100, Math.max(0, Math.round(safe)));
  return Math.round((l / 100) * 1000) / 1000;
}

/** Apply glass alpha + blur boost to the document (no-op outside browser). */
export function applyGlassLevel(level: number, blur = BLUR_DEFAULT): void {
  if (typeof document === 'undefined') return;
  document.documentElement.style.setProperty('--glass-alpha', String(glassAlpha(level)));
  document.documentElement.style.setProperty('--glass-blur-boost', String(blurBoost(blur)));
}
