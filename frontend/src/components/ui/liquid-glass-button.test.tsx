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

describe('every main action wears the accent (2026-12-15 liquid glass brief)', () => {
  const at = look.indexOf('  border-color: transparent;\n  background: var(--vx-logo-fill);\n  color: var(--vx-on-accent);\n  box-shadow: var(--lq-gloss);');
  const group = look.slice(look.lastIndexOf("html[data-template='liquid'] :is(", at), at);

  it('play, the primary button, the legacy primary classes, Sign in and Home\'s call to action share one rule', () => {
    expect(at).toBeGreaterThan(0);
    for (const sel of ['.vx-play-fab', '.vx-np-play', '.vx-liquid', '.vx-btn--primary', '.btn-primary', '.btn-premium', '.vx-topbar-signin', '.vx-email-submit', '.vx-auth-submit', '.vx-public-cta', '.vx-public-dock', '.vxh-cta:not(.is-quiet)']) {
      expect(group, sel).toContain(sel);
    }
  });

  it('the colourless pane is gone: no frosted ::before under the label', () => {
    expect(look).not.toContain('--lq-liquid-');
    expect(look).not.toMatch(/\.vx-liquid[^{]*::before/);
    expect(html).not.toContain('vx-liquid-glass');
  });
});
