/**
 * The playing song's artwork colours the app (2026-12-15 liquid glass brief):
 *   - the accent (play buttons, the chosen state, progress, accent text), and
 *   - the ambient background, three soft colour fields behind the glass.
 *
 * Both are worked out here, per theme, so they always keep contrast: the
 * accent is moved along its own hue until it clears AA as a fill, as text and
 * under its label; the ambient colours are pulled toward the window until
 * text laid straight on them still clears AA. Nothing here touches the DOM
 * except applyArtTheme. When the artwork gives no colour (grey, unreadable)
 * every value is cleared and the stylesheets fall back to coral.
 *
 * The ink numbers below are the look's (styles/templates/liquid.css);
 * artTheme.test.ts reads the stylesheet and fails if they drift.
 */

export type RGB = readonly [number, number, number];
export type Theme = 'dark' | 'light';

/** The window and the surfaces text sits on, per theme (liquid.css ink-950 / 900 / 800 / 500). */
export const INK: Record<Theme, { base: RGB; panel: RGB; raised: RGB; faint: RGB }> = {
  dark: { base: [11, 11, 18], panel: [18, 17, 27], raised: [33, 31, 46], faint: [160, 156, 178] },
  light: { base: [244, 241, 236], panel: [237, 233, 226], raised: [218, 212, 203], faint: [92, 85, 77] },
};

/** The label on an accent fill: near-black by night, white by day (liquid.css --vx-on-accent). */
export const ON_ACCENT: Record<Theme, RGB> = { dark: [34, 10, 6], light: [255, 255, 255] };

/** Ambient colours never brighter (night) / darker (day) than this relative luminance. */
export const AMBIENT_CAP: Record<Theme, number> = { dark: 0.03, light: 0.64 };

// ------------------------------------------------------------------ maths
const lin = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
export const luminance = ([r, g, b]: RGB): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function toHsl([r, g, b]: RGB): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return [f(0), f(8), f(4)];
}

const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as unknown as RGB;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const triplet = (c: RGB): string => `${c[0]} ${c[1]} ${c[2]}`;
export function parseTriplet(s: string | null | undefined): RGB | null {
  const m = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})$/.exec((s ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

// ----------------------------------------------------------------- accent
/** The four accent tiers the stylesheets read as --ember-600 / 500 / 400 / 300. */
export interface AccentSet {
  /** Pressed / deepest fill. */
  strong: RGB;
  /** The fill: play buttons, the chosen chip, progress. Holds its label at 4.5:1 and the surfaces at 3:1. */
  fill: RGB;
  /** Accent text on the panels and raised cards (4.5:1). */
  text: RGB;
  /** Softer accent text and hover (4.5:1 too). */
  soft: RGB;
}

/**
 * Move a colour along its hue until it works as the accent in `theme`, or
 * null when it has no hue worth keeping (the stylesheet's coral then holds).
 */
export function accentFor(rgb: RGB, theme: Theme): AccentSet | null {
  const [h, s0] = toHsl(rgb);
  if (s0 < 0.18) return null;
  const s = clamp(s0, 0.6, 0.9);
  const ink = INK[theme];
  const label = ON_ACCENT[theme];
  const okText = (c: RGB) => contrast(c, ink.panel) >= 4.5 && contrast(c, ink.raised) >= 4.5;
  if (theme === 'dark') {
    for (let l = 0.6; l <= 0.86; l += 0.01) {
      const fill = fromHsl(h, s, l);
      if (contrast(fill, ink.raised) < 3 || contrast(label, fill) < 4.5) continue;
      const text = firstLighter(h, s, l + 0.06, okText);
      const soft = firstLighter(h, s, l + 0.14, okText);
      if (!text || !soft) return null;
      return { strong: fromHsl(h, s, l - 0.06), fill, text, soft };
    }
    return null;
  }
  for (let l = 0.48; l >= 0.2; l -= 0.01) {
    const fill = fromHsl(h, s, l);
    if (contrast(label, fill) < 4.5 || !okText(fill)) continue;
    return { strong: fromHsl(h, s, l - 0.04), fill, text: fromHsl(h, s, l - 0.08), soft: fromHsl(h, s, l - 0.05) };
  }
  return null;
}

function firstLighter(h: number, s: number, from: number, ok: (c: RGB) => boolean): RGB | null {
  for (let l = from; l <= 0.96; l += 0.01) {
    const c = fromHsl(h, s, l);
    if (ok(c)) return c;
  }
  return null;
}

// ---------------------------------------------------------------- ambient
/**
 * Three colour fields for the background. Night: each pulled toward the
 * window until it is no brighter than AMBIENT_CAP.dark (so even the faintest
 * text tier, ink-500, keeps 4.5:1 laid straight on it). Day: lifted toward
 * the pearl window until it is no darker than AMBIENT_CAP.light.
 * Fewer than three artwork colours: the rest are neighbours on the wheel.
 */
export function ambientFor(colours: readonly RGB[], theme: Theme): [RGB, RGB, RGB] {
  const seed = colours[0];
  const [h, s, l] = toHsl(seed);
  const pool: RGB[] = [...colours.slice(0, 3)];
  const steps = [32, -44];
  while (pool.length < 3) pool.push(fromHsl((h + steps[pool.length - 1] + 360) % 360, clamp(s, 0.45, 0.8), clamp(l, 0.35, 0.6)));
  const base = INK[theme].base;
  const cap = AMBIENT_CAP[theme];
  const fit = (c: RGB): RGB => {
    // The largest share of the colour that keeps the cap (binary search on the mix).
    let lo = 0;
    let hi = theme === 'dark' ? 0.85 : 0.7;
    const ok = (t: number) => (theme === 'dark' ? luminance(mix(base, c, t)) <= cap : luminance(mix(base, c, t)) >= cap);
    if (ok(hi)) return mix(base, c, hi);
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (ok(mid)) lo = mid;
      else hi = mid;
    }
    return mix(base, c, lo);
  };
  return [fit(pool[0]), fit(pool[1]), fit(pool[2])];
}

// ------------------------------------------------------------------- DOM
const ACCENT_VARS = ['strong', 'fill', 'text', 'soft'] as const;
const ACCENT_NAMES: Record<(typeof ACCENT_VARS)[number], string> = { strong: '600', fill: '500', text: '400', soft: '300' };

/** Root custom properties for a palette: --art and both themes' accent tiers (pure: tested without a DOM). */
export function artThemeVars(palette: readonly RGB[] | null): Record<string, string | null> {
  const out: Record<string, string | null> = { '--art': palette?.[0] ? triplet(palette[0]) : null };
  for (const theme of ['dark', 'light'] as const) {
    const t = theme === 'dark' ? 'd' : 'l';
    const acc = palette?.[0] ? accentFor(palette[0], theme) : null;
    for (const k of ACCENT_VARS) out[`--acc-${t}-${ACCENT_NAMES[k]}`] = acc ? triplet(acc[k]) : null;
  }
  return out;
}

/**
 * One ambient layer's colours for both themes, as custom properties
 * (--amb-d-1..3, --amb-l-1..3). They go on the layer itself, not <html>, so
 * the old layer keeps its colours while the new one fades in over it.
 * Null palette: no properties, the stylesheet's resting colours show.
 */
export function ambientVars(palette: readonly RGB[] | null): Record<string, string> {
  if (!palette?.[0]) return {};
  const out: Record<string, string> = {};
  for (const theme of ['dark', 'light'] as const) {
    const amb = ambientFor(palette, theme);
    for (let i = 0; i < 3; i++) out[`--amb-${theme === 'dark' ? 'd' : 'l'}-${i + 1}`] = triplet(amb[i]);
  }
  return out;
}

/** Set (or clear, for null) the artwork's colours on <html>. */
export function applyArtTheme(palette: readonly RGB[] | null, root: HTMLElement = document.documentElement): void {
  for (const [name, value] of Object.entries(artThemeVars(palette))) {
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
}
