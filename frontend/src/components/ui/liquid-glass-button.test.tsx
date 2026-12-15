// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiquidButton, MetalButton, liquidButtonClass } from './liquid-glass-button';

afterEach(cleanup);

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf8');
const look = read('../../styles/templates/liquid.css');
const html = read('../../../index.html');

describe('LiquidButton', () => {
  it('is a button that never submits by accident, wears the liquid look and takes a ref', () => {
    const ref = createRef<HTMLButtonElement>();
    const onClick = vi.fn();
    render(<LiquidButton ref={ref} onClick={onClick}>Liquid Glass</LiquidButton>);
    const btn = screen.getByRole('button', { name: 'Liquid Glass' });
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.className).toBe('vx-btn vx-liquid vx-liquid--xl');
    expect(ref.current).toBe(btn);
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('sizes map onto the button scale; a link can borrow the classes', () => {
    expect(liquidButtonClass('md')).toBe('vx-btn vx-liquid');
    expect(liquidButtonClass('sm', 'x')).toBe('vx-btn vx-liquid vx-btn--sm x');
    expect(liquidButtonClass('icon')).toContain('vx-liquid--icon');
  });
});

describe('MetalButton', () => {
  it('keeps your own press handlers and does not submit a form', () => {
    const onMouseDown = vi.fn();
    const onMouseUp = vi.fn();
    render(<MetalButton variant="gold" onMouseDown={onMouseDown} onMouseUp={onMouseUp}>Gold</MetalButton>);
    const btn = screen.getByRole('button', { name: 'Gold' });
    expect(btn.getAttribute('type')).toBe('button');
    fireEvent.mouseDown(btn);
    expect(btn.style.transform).toBe('scale(0.97)');
    fireEvent.mouseUp(btn);
    expect(btn.style.transform).toBe('scale(1)');
    expect(onMouseDown).toHaveBeenCalledTimes(1);
    expect(onMouseUp).toHaveBeenCalledTimes(1);
  });
});

describe('every main action is liquid glass', () => {
  const at = look.indexOf('  isolation: isolate;\n  border-color: transparent;\n  background: transparent;');
  const group = look.slice(look.lastIndexOf("html[data-template='liquid'] :is(", at), at);

  it('the primary button, the legacy primary classes, Sign in and Home\'s call to action share one rule', () => {
    for (const sel of ['.vx-liquid', '.vx-btn--primary', '.btn-primary', '.btn-premium', '.vx-topbar-signin', '.vx-email-submit', '.vx-auth-submit', '.vx-public-cta', '.vx-public-dock', '.vxh-cta:not(.is-quiet)']) {
      expect(group, sel).toContain(sel);
    }
    expect(look).toContain('backdrop-filter: blur(calc(var(--lq-k) * 3px)) saturate(150%);');
  });

  it('no distortion filter: over a plain window it only smudged the glass (2026-12-15)', () => {
    expect(html).not.toContain('vx-liquid-glass');
    expect(look).not.toContain('url(#vx-liquid-glass)');
  });

  it('reduced transparency makes it solid and stops the frosting', () => {
    const reduced = look.slice(look.indexOf('@media (prefers-reduced-transparency: reduce) {\n  html[data-template=\'liquid\'] { --lq-liquid-a: 1; }'));
    expect(reduced.length).toBeGreaterThan(0);
    expect(reduced.slice(0, 600)).toContain('::before { -webkit-backdrop-filter: none; backdrop-filter: none; }');
  });
});

describe('the liquid label keeps AA', () => {
  const lin = (v: number): number => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const lum = ([r, g, b]: number[]): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a: number[], b: number[]): number => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const over = (fill: number[], alpha: number, backdrop: number[]): number[] => fill.map((c, i) => c * alpha + backdrop[i] * (1 - alpha));
  const WHITE = [255, 255, 255];
  /** An `--ink-N: r g b;` channel (n is the full name, ink-900) from the first block that starts with `selector {`. */
  const ink = (selector: string, n: string): number[] => {
    const block = look.slice(look.indexOf(`${selector} {`));
    return block.match(new RegExp(`--${n}: (\\d+) (\\d+) (\\d+);`))!.slice(1).map(Number);
  };
  const night = (n: string) => ink("html[data-template='liquid']:root", n);
  const noon = (n: string) => ink("html.light[data-template='liquid']:root", n);
  /** --lq-liquid-a at Solid (k 0), the default glass (k 1) and the clearest (k 1.15). */
  const alphaAt = (k: number) => Math.min(1, Math.max(0.55, 1 - k * 0.4));

  it('the pane is colourless, never clearer than 55%, and solid at Solid', () => {
    expect(look).toContain('--lq-liquid-a: clamp(0.55, calc(1 - var(--lq-k) * 0.4), 1);');
    expect(look).toContain('linear-gradient(180deg, rgb(255 255 255 / 0.1), rgb(255 255 255 / 0.04)), rgb(var(--ink-800) / var(--lq-liquid-a));');
    expect(look).toContain('linear-gradient(180deg, rgb(255 255 255 / 0.5), rgb(255 255 255 / 0.2)), rgb(var(--ink-850) / var(--lq-liquid-a));');
    expect(look.match(/--lq-liquid-ink: rgb\(var\(--ink-100\)\);/g)).toHaveLength(2);
  });

  it('by night: the light label on the glass over the window and the panels, at every glass level', () => {
    for (const k of [0, 1, 1.15]) for (const b of ['ink-950', 'ink-900', 'ink-850', 'ink-700']) {
      // The brightest part of the pane: the most white tint plus the highlight.
      const pane = over(WHITE, 0.14 * k * 0.5, over(WHITE, 0.1, over(night('ink-800'), alphaAt(k), night(b))));
      expect(ratio(night('ink-100'), pane), `over ${b} at k ${k}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('by day: the dark label on the glass over the window and white panels, at every glass level', () => {
    for (const k of [0, 1, 1.15]) for (const b of [noon('ink-950'), noon('ink-900'), WHITE]) {
      const pane = over(WHITE, 0.6 * k * 0.5, over(WHITE, 0.5, over(noon('ink-850'), alphaAt(k), b)));
      expect(ratio(noon('ink-100'), pane), `over ${b} at k ${k}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
