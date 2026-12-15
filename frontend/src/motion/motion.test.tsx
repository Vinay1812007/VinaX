// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { DURATION } from '@/utils/motion';
import { MotionProvider, TWEEN, staggerDelay, STAGGER_MAX, CountUp, rise, DEFAULT_MOTION, motionSet, route } from "@/motion";
import { BREAKPOINTS, layoutClassFor } from '@/constants/layout';

describe('motion presets', () => {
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

describe('motion tokens', () => {
  it('every spring is a visualDuration + bounce pair, within sane limits', () => {
    for (const [name, sp] of Object.entries(DEFAULT_MOTION.spring)) {
      expect(sp.type, name).toBe('spring');
      expect(sp.visualDuration, name).toBeGreaterThan(0.1);
      expect(sp.visualDuration, name).toBeLessThanOrEqual(0.6);
      expect(sp.bounce, name).toBeGreaterThanOrEqual(0);
      expect(sp.bounce, name).toBeLessThanOrEqual(0.35);
    }
  });

  it('2026-12-15 — three springs, reused: snappy, smooth, gentle; the older names are them by job', () => {
    const sp = DEFAULT_MOTION.spring;
    expect(new Set(Object.values(sp)).size).toBe(3);
    expect(sp.snappy.visualDuration).toBeLessThan(sp.smooth.visualDuration);
    expect(sp.smooth.visualDuration).toBeLessThan(sp.gentle.visualDuration);
    expect(sp.bouncy).toBe(sp.snappy);
    expect([sp.sheet, sp.layout]).toEqual([sp.smooth, sp.smooth]);
    expect(sp.scroll).toBe(sp.gentle);
  });

  it('durations mirror the CSS tokens', () => {
    expect(DEFAULT_MOTION.duration.base).toBe(DURATION.base / 1000);
    expect(DEFAULT_MOTION.duration.page).toBe(DURATION.page / 1000);
  });

  it('compact staggers less, travels less and drops parallax', () => {
    const compact = motionSet({ layout: 'compact' });
    const expanded = motionSet({ layout: 'expanded' });
    expect(compact.stagger.step).toBeLessThan(expanded.stagger.step);
    expect(compact.stagger.max).toBeLessThan(expanded.stagger.max);
    expect(compact.distance.route).toBeLessThan(expanded.distance.route);
    expect(compact.parallax).toBe(0);
    expect(expanded.parallax).toBeGreaterThan(0);
  });

  it('reduced motion removes travel, stagger, parallax and press', () => {
    const r = motionSet({ layout: 'large', reduced: true });
    expect(r.distance).toEqual({ route: 0, rise: 0, pop: 0 });
    expect(staggerDelay(5, r)).toBe(0);
    expect(r.parallax).toBe(0);
    expect(r.press).toBe(1);
  });

  it('route slides in the direction of travel and by the given distance', () => {
    const hidden = route.hidden as (c: { dir: number; d: number }) => { x: number };
    expect(hidden({ dir: 1, d: 14 }).x).toBe(14);
    expect(hidden({ dir: -1, d: 14 }).x).toBe(-14);
    expect(hidden({ dir: 1, d: 0 }).x).toBe(0);
  });
});

describe('layout classes', () => {
  it('map widths to compact / medium / expanded / large', () => {
    expect(layoutClassFor(360)).toBe('compact');
    expect(layoutClassFor(BREAKPOINTS.medium - 1)).toBe('compact');
    expect(layoutClassFor(BREAKPOINTS.medium)).toBe('medium');
    expect(layoutClassFor(800)).toBe('medium');
    expect(layoutClassFor(BREAKPOINTS.expanded)).toBe('expanded');
    expect(layoutClassFor(1366)).toBe('expanded');
    expect(layoutClassFor(BREAKPOINTS.large)).toBe('large');
    expect(layoutClassFor(1920)).toBe('large');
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

  it('outside src/motion, animation numbers come from the tokens, never inline', () => {
    // A spring, duration or ease written into a component drifts from the
    // rest of the app and ignores the layout class and reduced motion.
    const inline = /(stiffness|damping|mass|visualDuration|bounce)\s*:\s*[0-9.]+|transition=\{\{[^}]*\b(duration|delay)\s*:\s*[0-9.]+|ease\s*:\s*\[\s*[0-9.]/;
    for (const f of files) {
      if (f.includes('/motion/') || f.endsWith('.test.tsx') || f.endsWith('.test.ts')) continue;
      const src = readFileSync(f, 'utf8');
      if (!/from ['"]motion\/react(-m)?['"]/.test(src)) continue;
      expect(src, f).not.toMatch(inline);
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
