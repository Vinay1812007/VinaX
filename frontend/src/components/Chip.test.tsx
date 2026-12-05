// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Chip } from './Chip';

afterEach(cleanup);

describe('<Chip />', () => {
  it('is a medium control with a hit-area pad, so the touch target stays at 44px', () => {
    render(<Chip active>Songs</Chip>);
    const chip = screen.getByRole('button', { name: 'Songs' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    // 36px to look at, a pad to 44px to hit (ui.css .vx-chip / .vx-chip::after).
    // 7.0.1 shipped the smaller chip WITHOUT the pad; the stylesheet test below is why that cannot recur.
    expect(chip.className).toContain('vx-chip');
    expect(chip.className).toContain('vx-chip-on');
    expect(chip.getAttribute('type')).toBe('button');
  });

  it('its stylesheet keeps the hit box at the tap size', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const css = readFileSync(resolve(__dirname, '../styles/ui.css'), 'utf8');
    expect(css).toMatch(/\.vx-chip \{[^}]*min-height: var\(--control-h-sm\)/);
    expect(css).toMatch(/\.vx-chip::after \{[^}]*inset: calc\(\(var\(--control-h-sm\) - var\(--tap\)\) \/ 2\) 0/);
  });
});
