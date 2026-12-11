export type ResolvedTheme = 'dark' | 'light';

/** 1.15.1 — System follows the device's light/dark setting. Pure. */
export function resolveTheme(pref: unknown, systemPrefersDark: boolean): ResolvedTheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return systemPrefersDark ? 'dark' : 'light';
}

// ---------------------------------------------------------------------------
// App style ("template"): html[data-template] names the look the stylesheets
// in styles/templates/ are written for. 1.27: six — the Paper family (Paper,
// the default, with Indigo, Moss and Rosewood), Aurora (`vinax`) and
// Christmas, each in light or dark (README.md › App styles).
// ---------------------------------------------------------------------------

export type TemplateId = 'paper' | 'paper-indigo' | 'paper-moss' | 'paper-rosewood' | 'vinax' | 'christmas';
/**
 * 1.27 — Paper is the look the app opens in. Its family (Paper, Indigo, Moss,
 * Rosewood) shares one structure, styles/templates/paper.css, written for
 * `html[data-template|='paper']`: an id in the family is `paper` or starts
 * with `paper-`. Aurora (`vinax`, the default of 1.23–1.26) and Christmas stay.
 */
export const DEFAULT_TEMPLATE: TemplateId = 'paper';

/** The page canvas (= the style's --ink-950, the window behind the panels)
 *  per theme. The pre-paint script in index.html carries the same table —
 *  keep in sync (asserted in templates.test.ts). */
export const TEMPLATE_CANVAS: Record<TemplateId, { dark: string; light: string }> = {
  paper: { dark: '#141311', light: '#faf7f0' },
  'paper-indigo': { dark: '#0e101a', light: '#f8f9fd' },
  'paper-moss': { dark: '#0e1210', light: '#f7faf6' },
  'paper-rosewood': { dark: '#160e0f', light: '#fcf7f4' },
  vinax: { dark: '#000000', light: '#ffffff' },
  christmas: { dark: '#06100c', light: '#fafcfc' },
};

/** Every style id an earlier release stored opens in a style of today: the
 *  twelve of 11.0–1.13 in the default, the five of 1.25 in the nearest of the
 *  Paper family. Settings and backups that carry one of these are rewritten
 *  by the settings sanitiser. */
export const LEGACY_TEMPLATES: Readonly<Record<string, TemplateId>> = {
  lumen: 'paper',
  verdant: 'paper',
  monsoon: 'paper',
  harbour: 'paper',
  verse: 'paper',
  onyx: 'paper',
  aura: 'paper',
  pulse: 'paper',
  sangam: 'paper',
  nocturne: 'paper',
  vibe: 'paper',
  marquee: 'paper',
  // 1.27 — the five styles of 1.25 are retired; each opens in the nearest of the Paper family.
  studio: 'paper',
  analog: 'paper-rosewood',
  neon: 'paper-indigo',
  bloom: 'paper',
  utsav: 'paper-rosewood',
};

/** Anything not in the table (an older build's id, damaged storage) → default. */
export function normalizeTemplate(id: unknown): TemplateId {
  if (typeof id !== 'string') return DEFAULT_TEMPLATE;
  if (Object.prototype.hasOwnProperty.call(TEMPLATE_CANVAS, id)) return id as TemplateId;
  if (Object.prototype.hasOwnProperty.call(LEGACY_TEMPLATES, id)) return LEGACY_TEMPLATES[id];
  return DEFAULT_TEMPLATE;
}

/** Apply the theme class, the app style and the browser chrome colour. Idempotent.
 * Mirrored by the inline pre-paint script in index.html — keep in sync. */
export function applyThemeClasses(root: HTMLElement = document.documentElement, template?: unknown, theme: ResolvedTheme = 'dark'): void {
  root.classList.remove('amoled');
  root.classList.toggle('light', theme === 'light');
  root.classList.toggle('dark', theme === 'dark');
  // A caller that passes no style keeps whatever is already on <html>.
  const tpl = normalizeTemplate(template ?? root.dataset.template);
  root.dataset.template = tpl;
  const bg = TEMPLATE_CANVAS[tpl][theme];
  root.style.background = bg;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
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
