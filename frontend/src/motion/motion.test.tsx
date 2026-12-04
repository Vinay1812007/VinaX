// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { DURATION } from '@/utils/motion';
import { MotionProvider, TWEEN, staggerDelay, STAGGER_MAX, CountUp, rise } from "@/motion";

describe('Aurora motion presets', () => {
  it('tweens follow the duration tokens, and exits are quicker than entrances', () => {
    expect(TWEEN.base.duration).toBe(DURATION.base / 1000);
    expect(TWEEN.enter.duration).toBe(DURATION.slow / 1000);
    expect(TWEEN.exit.duration).toBeLessThan(TWEEN.enter.duration);
  });

  it('stagger caps the wait, so a long list never lags', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(3)).toBeCloseTo(0.12);
    expect(staggerDelay(100)).toBe(staggerDelay(STAGGER_MAX));
  });

  it('rise carries its delay in the variant (a variant transition beats the prop)', () => {
    const shown = rise.shown as (d: number) => { transition: { delay: number } };
    expect(shown(0.2).transition.delay).toBe(0.2);
  });
});

describe('MotionProvider', () => {
  it('renders children; reduced motion shows final numbers at once', () => {
    document.documentElement.classList.add('reduce-motion');
    render(
      <MotionProvider>
        <CountUp value={1234} />
      </MotionProvider>,
    );
    expect(screen.getByText('1,234')).toBeTruthy();
    document.documentElement.classList.remove('reduce-motion');
  });
});

describe('only the slim m component', () => {
  // LazyMotion strict throws on <motion.*>; this catches it before a page
  // ever renders, and keeps the full library (43 KB) out of the bundle.
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(name)) files.push(p);
    }
  };
  walk(resolve(__dirname, '..'));

  it('no file imports `motion` or `framer-motion` components directly', () => {
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/from ['"]framer-motion['"]/);
      expect(src, f).not.toMatch(/import\s*\{[^}]*\bmotion\b[^}]*\}\s*from ['"]motion\/react['"]/);
    }
  });

  it('the feature bundle is only ever imported dynamically', () => {
    for (const f of files) {
      if (f.endsWith('motion.test.tsx')) continue;
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/import\s+[^(]*from ['"](@\/motion\/features|\.\/features)['"]/);
    }
  });
});
