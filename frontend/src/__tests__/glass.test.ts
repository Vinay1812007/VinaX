/**
 * Adjustable frosted glass (4.12.0). Pins the alpha mapping's contract: level 0
 * is EXACTLY the classic solid look (alpha 1 — long-time users see zero
 * change until they touch the slider... except the new default), level 100
 * never goes fully transparent (text always keeps a frost to sit on), and
 * the pre-paint script in index.html carries the same math.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLUR_DEFAULT, GLASS_DEFAULT, blurBoost, glassAlpha } from '../utils/theme';
import { AMBIENT_CAP, luminance, type RGB } from '../utils/artTheme';

describe('glassAlpha', () => {
  it('level 0 = solid (the pre-4.12 look), monotonically more transparent up to 100', () => {
    expect(glassAlpha(0)).toBe(1);
    expect(glassAlpha(100)).toBe(0.45);
    let prev = glassAlpha(0);
    for (let l = 5; l <= 100; l += 5) {
      const a = glassAlpha(l);
      expect(a).toBeLessThan(prev);
      prev = a;
    }
  });

  it('never reaches full transparency and clamps junk input', () => {
    expect(glassAlpha(100)).toBeGreaterThanOrEqual(0.45);
    expect(glassAlpha(1000)).toBe(0.45);
    expect(glassAlpha(-50)).toBe(1);
    expect(Number.isNaN(glassAlpha(NaN))).toBe(false);
  });

  it('the shipped default is a mid-level frost', () => {
    expect(GLASS_DEFAULT).toBe(40);
    expect(glassAlpha(GLASS_DEFAULT)).toBeCloseTo(0.78, 2);
  });

  it('index.html pre-paint mirrors the same formula (no first-paint flash)', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).toContain('1 - 0.55 * (gl / 100)');
    expect(html).toContain('--glass-alpha');
  });

  it('the stylesheet derives blur/saturation from independent dials (4.13)', () => {
    const css = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf8');
    expect(css).toContain('--glass-alpha: 0.78');
    expect(css).toMatch(/--glass-bg: rgb\(27 20 31 \/ var\(--glass-alpha\)\)/);
    // 4.13 split: blur is its own dial (--glass-blur-boost 0..1) — sharp
    // glass and hazy solids are now BOTH reachable, which the single alpha
    // dial couldn't express.
    expect(css).toContain('--glass-blur-boost:');
    expect(css).toMatch(/--glass-blur: calc\(6px \+ var\(--glass-blur-boost\) \* 34px\)/);
  });
});

describe('blurBoost — the independent 4.13 blur dial', () => {
  it('0 → base blur only, 100 → maximum haze, clamps junk', () => {
    expect(blurBoost(0)).toBe(0);
    expect(blurBoost(100)).toBe(1);
    expect(blurBoost(50)).toBeCloseTo(0.5, 2);
    expect(blurBoost(1000)).toBe(1);
    expect(blurBoost(-50)).toBe(0);
    expect(Number.isNaN(blurBoost(NaN))).toBe(false);
  });
  it('shipped default is a moderate haze', () => {
    expect(BLUR_DEFAULT).toBe(40);
    expect(blurBoost(BLUR_DEFAULT)).toBeCloseTo(0.4, 2);
  });
});

/**
 * 10.1 — the frosted material scale. Text sits on the chrome (tab bar
 * labels, the top bar title), on the thick tier (menus, sheets) and on the
 * snackbar. Each fill is FLOORED, so whatever the Glass dial says and
 * whatever scrolls underneath — a white cover in the dark theme, a black one
 * in the light theme — the text keeps WCAG AA (4.5:1).
 */
describe('frosted materials keep text legible over any backdrop', () => {
  const index = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf8');
  const shell = readFileSync(resolve(__dirname, '../styles/shell.css'), 'utf8');

  const lin = (v: number): number => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const lum = ([r, g, b]: number[]): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a: number[], b: number[]): number => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  /** The fill composited over a backdrop at the fill's floor alpha. */
  const over = (fill: number[], alpha: number, backdrop: number[]): number[] => fill.map((c, i) => c * alpha + backdrop[i] * (1 - alpha));
  const WHITE = [255, 255, 255];

  it('the four tiers exist, follow both dials and are floored where text sits', () => {
    for (const t of ['thin', 'regular', 'chrome', 'thick']) {
      expect(index).toContain(`--vx-mat-${t}:`);
      expect(index).toMatch(new RegExp(`--vx-mat-${t}-blur: calc\\(\\d+px \\+ var\\(--glass-blur-boost\\)`));
      expect(index).toContain(`.vx-mat-${t}`);
    }
    expect(index).toContain('--vx-mat-thin: rgb(var(--ink-950) / calc(var(--glass-alpha)');
    expect(index).toContain('--vx-mat-chrome: rgb(var(--ink-950) / clamp(0.8, calc(var(--glass-alpha) + 0.06), 0.97))');
    expect(index).toContain('--vx-mat-thick: rgb(var(--ink-850) / clamp(0.86, calc(var(--glass-alpha) + 0.12), 0.98))');
    // 1.23 — the snackbar is an inverted solid pill, whatever the dial says.
    expect(shell).toContain('--mat-fill: rgb(var(--ink-100));');
  });

  it('the snackbar is an inverted pane: its type clears AA in both themes', () => {
    expect(ratio([5, 11, 28], [245, 249, 255])).toBeGreaterThanOrEqual(4.5);
    expect(ratio([244, 248, 255], [8, 18, 42])).toBeGreaterThanOrEqual(4.5);
  });

  const look = readFileSync(resolve(__dirname, '../styles/templates/liquid.css'), 'utf8');
  const day = readFileSync(resolve(__dirname, '../styles/templates/light.css'), 'utf8');
  const glass = readFileSync(resolve(__dirname, '../styles/glass.css'), 'utf8');
  const inkOf = (selector: string, name: string): number[] => {
    const block = look.slice(look.indexOf(`${selector} {`));
    return block.match(new RegExp(`--${name}: (\\d+) (\\d+) (\\d+);`))!.slice(1).map(Number);
  };
  const night = (n: string) => inkOf("html[data-template='liquid']:root", n);
  const noon = (n: string) => inkOf("html.light[data-template='liquid']:root", n);
  /** A grey of a given relative luminance: the brightest (night) or darkest (day) the background may be. */
  const greyOf = (l: number): number[] => {
    const c = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
    return [c * 255, c * 255, c * 255];
  };
  const NIGHT_BG = greyOf(AMBIENT_CAP.dark);
  const DAY_BG = greyOf(AMBIENT_CAP.light);
  const TEXT = ['ink-100', 'ink-200', 'ink-300', 'ink-400', 'ink-500'];

  it('2026-12-15 — three glass depths, each a full token set, by night and by day', () => {
    for (const d of ['base', 'raised', 'floating']) {
      for (const part of ['bg', 'blur', 'sat', 'edge', 'glow', 'shadow']) expect(look, `${d}-${part}`).toContain(`--glass-${d}-${part}:`);
      for (const part of ['bg', 'edge', 'glow', 'shadow']) expect(day, `day ${d}-${part}`).toContain(`--glass-${d}-${part}:`);
    }
    expect(look).toContain('--lq-k: clamp(0, calc((1 - var(--glass-alpha)) * 4.545), 1.15);');
    // Blur follows the Blur dial only; nothing in the look animates it.
    for (const css of [look, day, glass]) expect(css).not.toMatch(/transition:[^;]*backdrop-filter|@keyframes[^}]*backdrop-filter/);
  });

  it('the floors where text sits: base 0.5 by night, floating 0.82 by night and 0.72 by day', () => {
    expect(look).toContain('--glass-base-bg: rgb(var(--ink-900) / clamp(0.5, calc(1 - (1 - var(--glass-alpha)) * 2.2), 1));');
    expect(look).toContain('--glass-raised-bg: rgb(var(--ink-850) / clamp(0.6, calc(var(--glass-alpha) - 0.08), 1));');
    expect(look).toContain('--glass-floating-bg: rgb(var(--ink-850) / clamp(0.82, calc(var(--glass-alpha) + 0.04), 1));');
    expect(day).toContain('--glass-base-bg: rgb(255 255 255 / clamp(0.42,');
    expect(day).toContain('--glass-raised-bg: rgb(255 255 255 / clamp(0.56,');
    expect(day).toContain('--glass-floating-bg: rgb(var(--ink-950) / clamp(0.72,');
  });

  it('the living background: its resting colours keep to the caps that hold text AA on them', () => {
    const rest = (theme: 'd' | 'l', i: number) => glass.match(new RegExp(`--amb-${i}: var\\(--amb-${theme}-${i}, (\\d+) (\\d+) (\\d+)\\)`))!.slice(1).map(Number);
    for (const i of [1, 2, 3]) {
      expect(luminance(rest('d', i) as unknown as RGB), `night ${i}`).toBeLessThanOrEqual(AMBIENT_CAP.dark);
      expect(luminance(rest('l', i) as unknown as RGB), `day ${i}`).toBeGreaterThanOrEqual(AMBIENT_CAP.light);
      for (const ink of TEXT) {
        expect(ratio(night(ink), rest('d', i)), `night ${ink} on ${i}`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(noon(ink), rest('l', i)), `day ${ink} on ${i}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // It never blurs (gradients are soft already), and it calms down for those who ask.
    expect(glass.slice(glass.indexOf('.vx-ambient {'), glass.indexOf('/* ------------------------------------------------ 2.'))).not.toMatch(/filter:/);
    expect(glass).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n {2}\.vx-ambient-field \{ animation: none; \}/);
    expect(glass).toMatch(/@media \(prefers-reduced-transparency: reduce\) \{\n {2}\.vx-ambient-layer \{ display: none; \}/);
  });

  it('by night, every text tier clears AA laid on the brightest background, and on each depth over it, at the default and the clearest glass', () => {
    for (const ink of TEXT) expect(ratio(night(ink), NIGHT_BG), `bare ${ink}`).toBeGreaterThanOrEqual(4.5);
    for (const k of [1, 1.15]) {
      const base = over(WHITE, 0.07 * k, over(night('ink-900'), 0.5, NIGHT_BG));
      const raised = over(WHITE, 0.07 * k, over(night('ink-850'), 0.6, NIGHT_BG));
      for (const ink of TEXT) {
        expect(ratio(night(ink), base), `base ${ink} at ${k}`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(night(ink), raised), `raised ${ink} at ${k}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('by day, every text tier clears AA laid on the darkest background, and on each depth over it', () => {
    for (const ink of TEXT) expect(ratio(noon(ink), DAY_BG), `bare ${ink}`).toBeGreaterThanOrEqual(4.5);
    for (const [name, a] of [['base', 0.42], ['raised', 0.56]] as const) {
      for (const ink of TEXT) expect(ratio(noon(ink), over(WHITE, a, DAY_BG)), `${name} ${ink}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('what floats over the page holds AA over a white cover by night and a black one by day', () => {
    for (const ink of ['ink-100', 'ink-200', 'ink-300', 'ink-400']) expect(ratio(night(ink), over(night('ink-850'), 0.82, WHITE)), ink).toBeGreaterThanOrEqual(4.5);
    for (const ink of ['ink-100', 'ink-200', 'ink-300']) expect(ratio(night(ink), over(night('ink-900'), 0.82, WHITE)), `chrome ${ink}`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(night('ink-400'), over(night('ink-850'), 0.86, WHITE))).toBeGreaterThanOrEqual(4.5);
    expect(day).toContain('--vx-mat-chrome: rgb(var(--ink-950) / clamp(0.66,');
    expect(day).toContain('--vx-mat-thick: rgb(var(--ink-950) / clamp(0.74,');
    for (const ink of ['ink-100', 'ink-200', 'ink-300', 'ink-400']) expect(ratio(noon(ink), over(noon('ink-950'), 0.72, [0, 0, 0])), `floating ${ink}`).toBeGreaterThanOrEqual(4.5);
    for (const ink of ['ink-100', 'ink-300']) expect(ratio(noon(ink), over(noon('ink-950'), 0.66, [0, 0, 0])), ink).toBeGreaterThanOrEqual(4.5);
  });

  it('under reduced transparency every depth turns solid, by night and by day', () => {
    for (const css of [look, day]) {
      const block = css.slice(css.lastIndexOf('@media (prefers-reduced-transparency: reduce)'));
      for (const d of ['base', 'raised', 'floating']) expect(block, d).toMatch(new RegExp(`--glass-${d}-bg: rgb\\(.*/ 0\\.9\\d\\);`));
    }
  });

  it('both translucency fallbacks cover the materials', () => {
    const supportsNot = index.slice(index.indexOf('@supports not ((backdrop-filter'));
    expect(supportsNot.slice(0, supportsNot.indexOf('}\n}'))).toContain('.vx-mat-chrome');
    const reduced = index.slice(index.indexOf('@media (prefers-reduced-transparency: reduce)'));
    expect(reduced.slice(0, reduced.indexOf('}\n}'))).toContain('.vx-mat-thick');
  });
});
