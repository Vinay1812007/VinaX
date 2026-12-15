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
  const inkOf = (selector: string, name: string): number[] => {
    const block = look.slice(look.indexOf(`${selector} {`));
    return block.match(new RegExp(`--${name}: (\\d+) (\\d+) (\\d+);`))!.slice(1).map(Number);
  };
  const night = (n: string) => inkOf("html[data-template='liquid']:root", n);
  const noon = (n: string) => inkOf("html.light[data-template='liquid']:root", n);
  it('1.28 — Solid is solid: the sheen and the panels follow the dial', () => {
    expect(look).toContain('--lq-k: clamp(0, calc((1 - var(--glass-alpha)) * 4.545), 1.15);');
    expect(look).toContain('--vx-panel-fill: rgb(var(--ink-900) / clamp(0.5, calc(1 - (1 - var(--glass-alpha)) * 2.2), 1));');
    expect(look).toContain('--vx-mat-chrome: rgb(var(--ink-900) / clamp(0.82, calc(var(--glass-alpha) + 0.05), 1));');
    expect(look).toContain('--vx-mat-thick: rgb(var(--ink-850) / clamp(0.86, calc(var(--glass-alpha) + 0.1), 1));');
  });

  it('2026-12-15 — the window is plain: no coloured light behind the panes, by night or by day', () => {
    const shellOf = (css: string, sel: string) => css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)));
    expect(shellOf(look, "html[data-template='liquid']:root .vx-shell {")).toContain('background: rgb(var(--ink-950));');
    expect(shellOf(day, 'html.light[data-template]:root .vx-shell {')).toContain('background: rgb(var(--ink-900));');
    for (const css of [look, day]) expect(shellOf(css, '.vx-shell {')).not.toContain('radial-gradient');
    // Neutral greys: every surface tier has equal red and green and almost the same blue.
    for (const tone of [night, noon]) for (const t of ['ink-950', 'ink-900', 'ink-850', 'ink-800', 'ink-100']) {
      const [r, g, b] = tone(t);
      expect(r, t).toBe(g);
      expect(Math.abs(b - r), t).toBeLessThanOrEqual(7);
    }
  });

  it('2026-12-15 — the picture behind the glass: text keeps AA wherever it reads over it: through a panel, under the window bar, on a phone', () => {
    type Caps = { stone: { raw: number; top: number; panel: number; phone: number }; spheresMin: number };
    const caps = JSON.parse(readFileSync(resolve(__dirname, '../assets/backdrops/backdrops.json'), 'utf8')) as Caps;
    expect(look).toContain("background: url('../../assets/backdrops/stone-dark.webp') center bottom / cover no-repeat;");
    expect(look).toContain('opacity: clamp(0, var(--lq-k), 1);');
    expect(look).toContain('backdrop-filter: blur(calc(var(--lq-k) * 24px)) saturate(120%);');
    expect(look).toContain("html[data-template='liquid']:root .vx-shell::before { filter: blur(6px) brightness(0.55); }");
    expect(look).toMatch(/@media \(prefers-reduced-transparency: reduce\) \{\n {2}html\[data-template='liquid'\]:root \.vx-shell::before \{ display: none; \}/);
    expect(day).toContain("url('../../assets/backdrops/spheres-light.webp') center / cover no-repeat;");
    const grey = (v: number) => [v, v, v];
    // By night: what a panel frosts (the stone blurred), at the default glass and the clearest, under the sheen.
    for (const k of [1, 1.15]) {
      const lit = over(WHITE, 0.13 * k, over(night('ink-900'), 0.5, grey(caps.stone.panel)));
      for (const ink of ['ink-100', 'ink-200', 'ink-300', 'ink-400']) expect(ratio(night(ink), lit), `panel ${ink} at ${k}`).toBeGreaterThanOrEqual(4.5);
    }
    // Less glass (k 0.5) blurs less but the panel is 76% solid: even the sharp stone stays under it.
    const solidish = over(WHITE, 0.13 * 0.5, over(night('ink-900'), 0.758, grey(caps.stone.raw)));
    for (const ink of ['ink-100', 'ink-200', 'ink-300', 'ink-400']) expect(ratio(night(ink), solidish), `panel ${ink} at 0.5`).toBeGreaterThanOrEqual(4.5);
    // The window bar's strip at the top, sharp; and a phone, softened and dimmed.
    for (const ink of ['ink-100', 'ink-200', 'ink-300', 'ink-400']) expect(ratio(night(ink), grey(caps.stone.top)), `bar ${ink}`).toBeGreaterThanOrEqual(4.5);
    for (const ink of ['ink-100', 'ink-300', 'ink-400', 'ink-500']) expect(ratio(night(ink), grey(caps.stone.phone * 0.55)), `phone ${ink}`).toBeGreaterThanOrEqual(4.5);
    // By day the darkest shade darkens it; behind a panel a dot (14% black) may sit on it too.
    const shade = grey(caps.spheresMin);
    expect(day).toContain('radial-gradient(circle, rgb(0 0 0 / 0.14) 1.1px, transparent 1.7px) 0 0 / 22px 22px');
    const dot = over([0, 0, 0], 0.14, shade);
    for (const ink of ['ink-100', 'ink-300', 'ink-400']) expect(ratio(noon(ink), over(WHITE, 0.26, dot)), `panel ${ink}`).toBeGreaterThanOrEqual(4.5);
    for (const ink of ['ink-100', 'ink-300', 'ink-400', 'ink-500']) expect(ratio(noon(ink), shade), `phone ${ink}`).toBeGreaterThanOrEqual(4.5);
  });

  it('by night, panel text clears AA on the clearest panel, at the default and at the deepest glass', () => {
    for (const k of [1, 1.15]) {
      const panel = over(night('ink-900'), 0.5, night('ink-950'));
      const lit = over(WHITE, 0.13 * k, panel);
      for (const ink of ['ink-100', 'ink-200', 'ink-300', 'ink-400']) expect(ratio(night(ink), lit), `${ink} at ${k}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('by day, panel text clears AA on the clearest glass', () => {
    expect(day).toContain('--vx-panel-fill: rgb(255 255 255 / clamp(0.26, calc(1 - (1 - var(--glass-alpha)) * 3.4), 1));');
    for (const ink of ['ink-100', 'ink-300', 'ink-400']) expect(ratio(noon(ink), over(WHITE, 0.26, noon('ink-900'))), ink).toBeGreaterThanOrEqual(4.5);
  });

  it('1.28 — what floats over the page holds AA over a white cover by night and a black one by day', () => {
    for (const ink of ['ink-100', 'ink-200', 'ink-300']) expect(ratio(night(ink), over(night('ink-900'), 0.82, WHITE)), ink).toBeGreaterThanOrEqual(4.5);
    expect(ratio(night('ink-400'), over(night('ink-850'), 0.86, WHITE))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(night('ember-400'), over(night('ink-850'), 0.86, WHITE))).toBeGreaterThanOrEqual(4.5);
    expect(day).toContain('--vx-mat-chrome: rgb(var(--ink-950) / clamp(0.66,');
    expect(day).toContain('--vx-mat-thick: rgb(var(--ink-950) / clamp(0.74,');
    for (const ink of ['ink-100', 'ink-300']) expect(ratio(noon(ink), over(noon('ink-950'), 0.66, [0, 0, 0])), ink).toBeGreaterThanOrEqual(4.5);
  });

  it('both translucency fallbacks cover the materials', () => {
    const supportsNot = index.slice(index.indexOf('@supports not ((backdrop-filter'));
    expect(supportsNot.slice(0, supportsNot.indexOf('}\n}'))).toContain('.vx-mat-chrome');
    const reduced = index.slice(index.indexOf('@media (prefers-reduced-transparency: reduce)'));
    expect(reduced.slice(0, reduced.indexOf('}\n}'))).toContain('.vx-mat-thick');
  });
});
