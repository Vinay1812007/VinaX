import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AMBIENT_CAP, INK, ON_ACCENT, accentFor, ambientFor, ambientVars, artThemeVars, contrast, luminance, parseTriplet, type RGB } from './artTheme';

const look = readFileSync(resolve(__dirname, '../styles/templates/liquid.css'), 'utf8');
function inkOf(selector: string, name: string): RGB {
  const block = look.slice(look.indexOf(`${selector} {`));
  return block.match(new RegExp(`--${name}: (\\d+) (\\d+) (\\d+);`))!.slice(1).map(Number) as unknown as RGB;
}

/** Every hue at a spread of saturations and lightnesses, as artwork might give. */
const SAMPLES: RGB[] = [];
for (let h = 0; h < 360; h += 6) {
  for (const [s, l] of [[0.9, 0.5], [0.5, 0.35], [0.7, 0.7], [0.35, 0.55]]) {
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))));
    };
    SAMPLES.push([f(0), f(8), f(4)]);
  }
}

describe('the numbers match the look', () => {
  it.each([
    ['dark', "html[data-template='liquid']:root"],
    ['light', "html.light[data-template='liquid']:root"],
  ] as const)('%s ink tiers are liquid.css’s', (theme, sel) => {
    expect(INK[theme].base).toEqual(inkOf(sel, 'ink-950'));
    expect(INK[theme].panel).toEqual(inkOf(sel, 'ink-900'));
    expect(INK[theme].raised).toEqual(inkOf(sel, 'ink-800'));
    expect(INK[theme].faint).toEqual(inkOf(sel, 'ink-500'));
  });
  it('the accent labels are the stylesheet’s', () => {
    expect(look).toContain(`--vx-on-accent: rgb(${ON_ACCENT.dark.join(' ')});`);
    expect(look).toContain(`--vx-on-accent: rgb(${ON_ACCENT.light.join(' ')});`);
  });
});

describe.each(['dark', 'light'] as const)('%s accent from artwork', (theme) => {
  const ink = INK[theme];
  it('every accent it gives clears AA as text, 3:1 as a fill, 4.5:1 under its label', () => {
    for (const c of SAMPLES) {
      const a = accentFor(c, theme);
      if (!a) continue;
      expect(contrast(a.fill, ink.raised), `fill ${c}`).toBeGreaterThanOrEqual(3);
      expect(contrast(a.fill, ink.panel), `fill ${c}`).toBeGreaterThanOrEqual(3);
      expect(contrast(ON_ACCENT[theme], a.fill), `label ${c}`).toBeGreaterThanOrEqual(4.5);
      for (const t of [a.text, a.soft]) for (const bg of [ink.panel, ink.raised]) expect(contrast(t, bg), `text ${c}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('keeps the artwork’s colour for nearly every coloured cover', () => {
    const kept = SAMPLES.filter((c) => accentFor(c, theme)).length;
    expect(kept / SAMPLES.length).toBeGreaterThan(0.95);
  });
  it('gives nothing for grey artwork, so coral holds', () => {
    expect(accentFor([128, 128, 128], theme)).toBeNull();
    expect(accentFor([20, 20, 22], theme)).toBeNull();
  });
});

describe.each(['dark', 'light'] as const)('%s ambient background', (theme) => {
  const ink = INK[theme];
  it('stays within its cap, so the faintest text tier keeps 4.5:1 laid straight on it', () => {
    for (const c of SAMPLES) {
      for (const amb of ambientFor([c], theme)) {
        const l = luminance(amb);
        if (theme === 'dark') expect(l).toBeLessThanOrEqual(AMBIENT_CAP.dark + 1e-3);
        else expect(l).toBeGreaterThanOrEqual(AMBIENT_CAP.light - 1e-3);
        expect(contrast(ink.faint, amb), `${c} → ${amb}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('always gives three colours, filling in neighbours on the wheel', () => {
    expect(ambientFor([[200, 40, 60]], theme)).toHaveLength(3);
    const [a, b] = ambientFor([[200, 40, 60]], theme);
    expect(a).not.toEqual(b);
  });
});

describe('the properties', () => {
  it('a palette sets --art and both themes’ accents; null clears them all', () => {
    const on = artThemeVars([[220, 60, 90]]);
    expect(on['--art']).toBe('220 60 90');
    for (const t of ['d', 'l']) for (const n of ['600', '500', '400', '300']) expect(parseTriplet(on[`--acc-${t}-${n}`]), `${t}-${n}`).not.toBeNull();
    const off = artThemeVars(null);
    expect(Object.values(off).every((v) => v === null)).toBe(true);
    expect(Object.keys(off)).toEqual(Object.keys(on));
  });
  it('ambient properties go per layer, for both themes', () => {
    expect(Object.keys(ambientVars([[40, 120, 220]])).sort()).toEqual(['--amb-d-1', '--amb-d-2', '--amb-d-3', '--amb-l-1', '--amb-l-2', '--amb-l-3']);
    expect(ambientVars(null)).toEqual({});
  });
  it('the stylesheet reads every accent tier with coral underneath', () => {
    for (const t of ['d', 'l']) for (const n of ['600', '500', '400', '300']) expect(look).toMatch(new RegExp(`--ember-${n}: var\\(--acc-${t}-${n}, \\d+ \\d+ \\d+\\);`));
  });
});
