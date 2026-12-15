/**
 * The look's contract (Simple, 2026-12-15) (README.md › The look), read from the REAL
 * stylesheets: there is one look, it keeps its text and accent tiers readable
 * in light and dark, its colour blocks keep their weight in the cascade, and
 * the window colour painted before first paint is the one the app paints.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CANVAS, LOOK } from '../utils/theme';

const read = (p: string): string => readFileSync(resolve(__dirname, p), 'utf8');
const css = read('../styles/templates/simple.css');
const base = read('../styles/templates/base.css');
const root = read('../styles/index.css');
const html = read('../../index.html');

type RGB = [number, number, number];
function tokensOf(sheet: string, selector: string): Record<string, RGB> {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no block ${selector}`);
  const body = sheet.slice(at, sheet.indexOf('\n}', at));
  const out: Record<string, RGB> = {};
  // A plain triplet, or the resting value under an artwork-driven one: var(--acc-d-500, R G B).
  for (const m of body.matchAll(/--([\w-]+):\s*(?:var\(--[\w-]+,\s*)?(\d+)\s+(\d+)\s+(\d+)\)?\s*;/g)) out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  return out;
}
const hex = ([r, g, b]: RGB): string => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const lum = ([r, g, b]: RGB): number => {
  const ch = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};
const ratio = (a: RGB, b: RGB): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const dark = tokensOf(css, `html[data-template='${LOOK}']:root`);
const day = { ...dark, ...tokensOf(css, `html.light[data-template='${LOOK}']:root`) };
/** The label on the pink: black by night, white by day. */
const ON_ACCENT: Record<'dark' | 'light', RGB> = { dark: [0, 0, 0], light: [255, 255, 255] };

describe('one look', () => {
  it('ships one stylesheet set and no picker', () => {
    expect(readdirSync(resolve(__dirname, '../styles/templates')).sort()).toEqual(['base.css', 'index.css', 'shared.css', 'simple.css']);
    expect(existsSync(resolve(__dirname, '../constants/templates.ts'))).toBe(false);
    const settings = read('../pages/SettingsPage.tsx');
    expect(settings).not.toMatch(/App style|Snowfall/);
  });

  it('paints the same window colour before first paint as --ink-950, in both themes', () => {
    expect(hex(dark['ink-950'])).toBe(CANVAS.dark);
    expect(hex(day['ink-950'])).toBe(CANVAS.light);
    expect(html).toContain(`var bg = dark ? '${CANVAS.dark}' : '${CANVAS.light}';`);
    expect(html).toContain(`setAttribute('data-template', '${LOOK}')`);
  });

  it('index.css :root carries the same dark ramp, so nothing painted before the look flashes another colour', () => {
    const r = tokensOf(root, ':root');
    for (const k of Object.keys(dark).filter((x) => /^(ink|ember|tide)-/.test(x))) expect(lastOf(k) ?? r[k], k).toEqual(dark[k]);
  });
});

/** The last `--name: R G B;` of any plain :root block in index.css (several stack; the more-contrast one is its own case). */
function lastOf(name: string): RGB | null {
  let out: RGB | null = null;
  for (const m of root.matchAll(/^:root\s*\{([^}]*)\}/gm)) {
    const t = new RegExp(`--${name}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)\\s*;`).exec(m[1]);
    if (t) out = [Number(t[1]), Number(t[2]), Number(t[3])];
  }
  return out;
}

describe.each([['dark', dark], ['light', day]] as const)('%s: readable', (theme, t) => {
  it.each([['ink-100', 7], ['ink-200', 7], ['ink-300', 4.5], ['ink-400', 4.5], ['ink-500', 4.5], ['ember-400', 4.5], ['tide-400', 4.5]] as const)('%s text ≥ %s:1 on the panels and on raised cards', (token, min) => {
    for (const bg of ['ink-900', 'ink-800']) expect(ratio(t[token], t[bg]), `${token} on ${bg}`).toBeGreaterThanOrEqual(min);
  });
  it('the coral accent: rings and icons clear 3:1, its label 4.5:1 on it', () => {
    expect(ratio(t['ember-500'], t['ink-900'])).toBeGreaterThanOrEqual(3);
    expect(ratio(ON_ACCENT[theme], t['ember-500'])).toBeGreaterThanOrEqual(4.5);
  });
  it('2026-12-15 Simple — pure black by night, white by day, neutral greys', () => {
    expect(hex(t['ink-950'])).toBe(theme === 'dark' ? '#000000' : '#ffffff');
    for (const k of ['ink-900', 'ink-850', 'ink-800', 'ink-700', 'ink-500', 'ink-300', 'ink-100']) {
      const [r, g, b] = t[k];
      expect(r === g && g === b, k).toBe(true);
    }
  });
  it('the pink from the logo is the one accent', () => {
    const [r, g, b] = t['ember-500'];
    expect(r).toBeGreaterThan(g);
    expect(b).toBeGreaterThan(g);
  });
  it('the main button (type colour, window-colour label) holds 7:1', () => {
    expect(ratio(t['ink-100'], t['ink-950'])).toBeGreaterThanOrEqual(7);
  });
  it('the surface ramp is ordered, so one tier up always means more contrast', () => {
    const l = ['ink-950', 'ink-900', 'ink-850', 'ink-800', 'ink-700'].map((k) => lum(t[k]));
    expect(l).toEqual([...l].sort((a, b) => (theme === 'dark' ? a - b : b - a)));
  });
});

describe('no glass', () => {
  it('every older material token is solid, unblurred and unsaturated', () => {
    for (const k of ['--glass-alpha: 1;', '--glass-base-blur: 0px;', '--glass-raised-blur: 0px;', '--glass-floating-blur: 0px;', '--glass-floating-sat: 100%;', '--vx-mat-sat: 100%;']) expect(css).toContain(k);
    expect(css).not.toMatch(/backdrop-filter:\s*blur\((?!0)/);
    expect(css).toContain(`--vx-on-accent: rgb(${ON_ACCENT.dark.join(' ')});`);
    expect(css).toContain(`--vx-on-accent: rgb(${ON_ACCENT.light.join(' ')});`);
  });
});

describe('the cascade', () => {
  const blocks = (sheet: string) => [...sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => [sel.replace(/@media[^{]*/, '').trim(), body] as const);
  it('every rule of the look starts from its own hook', () => {
    for (const [sel] of blocks(css)) if (sel) expect(sel).toMatch(/^html(\.light|\.hc|\.hc\.light)?\[data-template='simple'\]/);
  });
  it('colour tokens and the window paint carry :root, for their weight', () => {
    for (const [sel, body] of blocks(css)) {
      if (/--(ink|ember|tide)-\d+\s*:/.test(body) || (/\.(vx-shell|vx-workspace)$/.test(sel) && /background/.test(body))) expect(sel).toContain(':root');
    }
  });
  it('high contrast and reduced motion still win', () => {
    expect(base).toContain('html.hc[data-template]:not(#_) {');
    expect(base).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*html\[data-template\] \.animate-fade-up \{ animation: none !important; \}/);
    for (const pair of ['--radius-art: var(--tpl-r-art-sm);', '--radius-control: var(--tpl-r-control);', '--radius-tile: var(--tpl-r-tile);', '--radius-input: var(--tpl-r-input);']) expect(base).toContain(pair);
  });
});
