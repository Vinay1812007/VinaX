import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The owner console wears the listener app's colours (css/theme.css against
 * styles/templates/stage.css), and its text stays readable (WCAG AA) on every
 * surface in both themes.
 */
const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
type Tokens = Record<string, string>;
const tokens = (css: string, sel: RegExp): Tokens => {
  const m = css.match(sel);
  if (!m) throw new Error(`no block for ${String(sel)}`);
  return Object.fromEntries([...m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
};
const theme = read('public/admin/css/theme.css');
const stage = read('src/styles/templates/stage.css');
const themes = {
  dark: { t: tokens(theme, /:root\s*\{([\s\S]*?)\n\}/), app: tokens(stage, /^html\[data-template='stage'\]:root\s*\{([\s\S]*?)\n\}/m), window: null },
  light: { t: tokens(theme, /html\.light\s*\{([\s\S]*?)\n\}/), app: tokens(stage, /^html\.light\[data-template='stage'\]:root\s*\{([\s\S]*?)\n\}/m), window: stage.match(/--vx-window: rgb\((235 235 235)\)/)?.[1] },
};

type Rgb = [number, number, number];
const hex = (v: string): Rgb => {
  const m = v.match(/^#([0-9a-f]{6})$/i);
  if (!m) throw new Error(`not a hex colour: ${v}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as Rgb;
};
const ink = (v: string): string => '#' + v.split(' ').map((n) => Number(n).toString(16).padStart(2, '0')).join('');
/** An `rgb(r g b / a)` colour laid over an opaque one. */
const over = (v: string, base: Rgb): Rgb => {
  const m = v.match(/^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/);
  if (!m) return hex(v);
  const a = Number(m[4]);
  return [1, 2, 3].map((i) => Number(m[i]) * a + base[i - 1] * (1 - a)) as Rgb;
};
const lum = (c: Rgb): number => {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe.each(['dark', 'light'] as const)('owner console colours, %s', (name) => {
  const { t, app, window } = themes[name];

  it('are the app’s: window, panel, cards, type and the green', () => {
    expect(t['--bg']).toBe(ink(window ?? app['--ink-950']));
    expect(t['--canvas']).toBe(ink(app['--ink-950']));
    expect(t['--panel']).toBe(ink(app['--ink-900']));
    expect(t['--surface']).toBe(ink(app['--ink-850']));
    expect(t['--surface-2']).toBe(ink(app['--ink-800']));
    expect(t['--surface-3']).toBe(ink(app['--ink-700']));
    expect(t['--text']).toBe(ink(app['--ink-100']));
    expect(t['--accent-fill']).toBe(ink(app['--ember-500']));
    expect(t['--accent-fill-hover']).toBe(ink(app['--ember-400']));
    expect(t['--theme-color']).toBe(t['--bg']);
  });

  it('keep every text token AA on every surface, and on its own tint', () => {
    const low: string[] = [];
    const check = (label: string, fg: string, bg: Rgb) => { const c = contrast(hex(t[fg]), bg); if (c < 4.5) low.push(`${label} ${c.toFixed(2)}`); };
    for (const s of ['--bg', '--canvas', '--panel', '--surface', '--surface-2', '--surface-3', '--field', '--pop']) {
      for (const f of ['--text', '--text-2', '--text-3']) check(`${f} on ${s}`, f, hex(t[s]));
      if (s === '--surface-3') continue; // a pill's neutral fill: neutral text only
      for (const f of ['--accent', '--ok', '--warn', '--bad', '--info']) check(`${f} on ${s}`, f, hex(t[s]));
      for (const f of ['--text', '--text-2']) for (const w of ['--tonal', '--tonal-hover']) check(`${f} on ${w} on ${s}`, f, over(t[w], hex(t[s])));
    }
    for (const s of ['--panel', '--surface', '--surface-2', '--pop']) {
      for (const f of ['accent', 'ok', 'warn', 'bad', 'info']) check(`--${f} on --${f}-soft on ${s}`, `--${f}`, over(t[`--${f}-soft`], hex(t[s])));
    }
    check('--on-accent on --accent-fill', '--on-accent', hex(t['--accent-fill']));
    check('--on-accent on --accent-fill-hover', '--on-accent', hex(t['--accent-fill-hover']));
    check('--on-text on --text', '--on-text', hex(t['--text']));
    for (const f of ['--ok', '--bad']) check(`--on-status on ${f}`, '--on-status', hex(t[f]));
    expect(low).toEqual([]);
  });

  it('keep chart colours visible on a card (3:1)', () => {
    for (let i = 1; i <= 6; i += 1) expect(contrast(hex(t[`--c${i}`]), hex(t['--surface'])), `--c${i}`).toBeGreaterThanOrEqual(3);
  });
});
