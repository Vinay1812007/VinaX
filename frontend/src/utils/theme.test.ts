// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CANVAS, LOOK, applyThemeClasses, resolveTheme } from './theme';

const css = readFileSync('src/styles/index.css', 'utf8');

/** Last definition wins the cascade — assert the v3.8 MODERN MINIMAL era is
 *  what ships. Multiple :root blocks stack in this file (three previous
 *  redesigns still live above), and the last one is the one users see. */
function lastValue(varName: string): string {
  // Only :root blocks count — accent skins (html[data-accent=…]) and the
  // light/AMOLED themes legitimately re-pitch the same tokens for THEIR
  // canvas; the default cascade is whatever the last :root says.
  const roots = [...css.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const re = new RegExp(`${varName.replace(/[-[\]/{}()*+?.\\^$|]/g, '\\$&')}:\\s*([^;]+);`, 'g');
  let last = '';
  for (const block of roots) for (const m of block.matchAll(re)) last = m[1].trim();
  return last;
}

describe('color tokens (Liquid glass, 2026-12-15)', () => {
  it('brand ramps: coral and a soft violet over the deep ink-plum window', () => {
    expect(lastValue('--ember-400')).toBe('255 150 134');
    expect(lastValue('--ember-500')).toBe('255 122 104');
    expect(lastValue('--tide-500')).toBe('168 132 255');
    expect(lastValue('--ink-950')).toBe('11 11 18');
    expect(lastValue('--ink-900')).toBe('18 17 27');
    expect(lastValue('--ink-100')).toBe('247 246 251');
    expect(lastValue('--surface-sidebar')).toBe('rgb(var(--ink-950))');
  });

  it('one radius scale: 10px controls, 14px cards, 20px panels (9.0)', () => {
    expect(lastValue('--vx-radius-control')).toBe('10px');
    expect(lastValue('--vx-radius-card')).toBe('14px');
    expect(lastValue('--vx-radius-panel')).toBe('20px');
  });

  it('glass recipe is ADJUSTABLE — separate alpha and blur dials (4.13)', () => {
    // 4.13 split the single alpha dial from 4.12 into TWO: --glass-alpha
    // controls translucency, --glass-blur-boost (0..1) controls blur haze
    // independently. This lets users pick "sharp glass" OR "hazy solid" —
    // moods the single dial couldn't express. The reduced-transparency
    // fallback still forces --surface-solid.
    expect(css).toContain('--glass-bg: rgb(27 20 31 / var(--glass-alpha))');
    expect(css).toContain('--glass-blur-boost:');
    expect(css).toContain('--glass-blur: calc(6px + var(--glass-blur-boost) * 34px)');
    expect(css).toContain('prefers-reduced-transparency');
  });

  it('hero gradient follows the selected accent', () => {
    // One hue family only, so the surface never fights the content.
    expect(lastValue('--gradient-primary')).toBe('linear-gradient(180deg, rgb(var(--ember-400)), rgb(var(--ember-500)))');
  });

  it('defines hairline glass borders', () => {
    // v3.8 borders are dialled way down (was 0.12 / 0.65). Fewer visual
    // lines is the "modern minimal" ask.
    expect(css).toContain('--glass-border: rgba(255, 255, 255, 0.06)');
  });

  it('lyric tokens (v3.1.1): active / dim / passed', () => {
    expect(css).toContain('--lyric-active: 255 255 255');
    expect(css).toContain('--lyric-dim: 148 163 184');
    expect(css).toContain('--lyric-passed: rgba(255, 255, 255, 0.35)');
    // every lyric surface consumes the tokens through these classes
    expect(css).toContain('.vx-lyric-active');
    expect(css).toContain('.vx-lyric-dim');
    expect(css).toContain('.vx-lyric-passed');
  });
});

describe('the one look, applied', () => {
  it('stamps the look and the window colour of the theme, whatever was there before', () => {
    const el = document.createElement('html');
    el.dataset.template = 'paper-moss'; // a page an older build left open
    applyThemeClasses(el, 'dark');
    expect(el.dataset.template).toBe(LOOK);
    expect(el.style.background).toBe('rgb(11, 11, 18)');
    applyThemeClasses(el, 'light');
    expect(el.style.background).toBe('rgb(244, 241, 236)');
    expect(CANVAS).toEqual({ dark: '#0b0b12', light: '#f4f1ec' });
  });

  it('1.15.1 — light or dark, and a black class an older build left behind is removed', () => {
    const root = document.createElement('html');
    root.classList.add('amoled');
    applyThemeClasses(root, 'light');
    expect(root.classList.contains('light')).toBe(true);
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.classList.contains('amoled')).toBe(false);
    applyThemeClasses(root, 'dark');
    expect(root.classList.contains('light')).toBe(false);
    expect(root.classList.contains('dark')).toBe(true);
  });

  it('1.15.1 — System follows the device; Light and Dark are fixed; anything else is System', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('amoled', false)).toBe('light');
    expect(resolveTheme(undefined, true)).toBe('dark');
  });
});

describe('contrast (WCAG AA on the documented pairs)', () => {
  function lum(hex: string): number {
    const c = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => {
      const v = parseInt(c.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a: string, b: string): number {
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  }

  it('lyric colors meet AA on the canvas (v3.1.1)', () => {
    expect(contrast('#ffffff', '#0a132a')).toBeGreaterThanOrEqual(7);
    expect(contrast('#94a3b8', '#0a132a')).toBeGreaterThanOrEqual(4.5);
  });
});
