import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * UI rebuild Phase 11 — the style guard. New CSS reads the design tokens
 * (styles/tokens.css: colours, radii, durations, curves); this keeps the
 * raw values from creeping back:
 *   - no raw pill radius (999px / 9999px) anywhere: use var(--radius-pill);
 *   - the design system's own files (tokens.css, ui.css) stay token-only;
 *   - every other stylesheet may only LOSE raw hex colours and raw ms
 *     durations: its count can never rise above the baseline below.
 * Lower a baseline when you remove raw values; never raise it — add a token.
 * Artwork-like colours (the Live orb's rainbow, demo covers, masks) are the
 * legitimate remainder.
 */
const STYLES = join(__dirname, '..', 'styles');
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.css') ? [p] : [];
});
const code = (p: string) => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const hex = (s: string) => (s.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).length;
const ms = (s: string) => (s.match(/\b\d{2,4}ms\b/g) ?? []).length;

/** [raw hex colours, raw ms durations] per stylesheet, lowered 2026-12-15 (liquid glass cleanup), re-measured 2026-12-04 at the end of the
 *  Aurora redesign (was 2026-11-13). Lower a number when you remove one; never raise one. */
const BASELINE: Record<string, [number, number]> = {
  'index.css': [8, 9],
  'overlays.css': [5, 8],
  'pages/browse.css': [1, 1],
  'pages/design.css': [19, 0],
  'pages/home.css': [2, 1],
  'pages/language-picker.css': [0, 1],
  'pages/library.css': [2, 2],
  'pages/player.css': [15, 5],
  'pages/radio.css': [0, 1],
  'pages/secondary.css': [0, 1],
  'pages/together.css': [5, 2],
  'pages/tracklist.css': [2, 5],
  'pages/vinaxai.css': [0, 0],
  /** The Live voice view's styles from the old VinaX AI page, until the voice redesign replaces it. */
  'pages/vinaxai-live.css': [24, 11],
  'shell.css': [1, 0],
  'signin.css': [3, 0],
  'templates/base.css': [0, 1],
  'tokens.css': [6, 6],
  'ui.css': [4, 0]
};
/** Stylesheets still allowed a raw pill (none since UI rebuild Phase 9 moved sign-in onto the tokens). */
const PILL_PENDING = new Set<string>();

describe('style guard', () => {
  const all = files(STYLES).map((p) => [relative(STYLES, p), code(p)] as const);

  it('found the stylesheets', () => expect(all.length).toBeGreaterThan(20));

  it('no raw pill radius: use var(--radius-pill)', () => {
    const bad = all.filter(([f, s]) => !PILL_PENDING.has(f) && /border-radius:\s*9{3,4}px/.test(s)).map(([f]) => f);
    expect(bad).toEqual([]);
  });

  it('the design system files stay token-only', () => {
    const ui = all.find(([f]) => f === 'ui.css')![1];
    expect(ms(ui), 'ui.css: use --dur-*').toBe(0);
    expect(ui.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], 'ui.css: only white (thumbs, danger labels)').toEqual((ui.match(/#fff\b/g) ?? []));
  });

  it('no stylesheet gains raw colours or durations', () => {
    const over: string[] = [];
    for (const [f, s] of all) {
      const [h, m] = BASELINE[f] ?? [0, 0];
      if (hex(s) > h) over.push(`${f}: ${hex(s)} raw colours (baseline ${h}) — use a token`);
      if (ms(s) > m) over.push(`${f}: ${ms(s)} raw durations (baseline ${m}) — use --dur-*`);
    }
    expect(over).toEqual([]);
  });
});
