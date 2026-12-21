// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useStickToBottom } from './useStickToBottom';

/** A scroller jsdom can't lay out: its content height is set by hand. */
function box(height: number): HTMLDivElement & { content: number } {
  const el = document.createElement('div') as HTMLDivElement & { content: number };
  el.content = height;
  Object.defineProperty(el, 'scrollHeight', { get: () => el.content });
  Object.defineProperty(el, 'clientHeight', { get: () => 200 });
  return el;
}

describe('useStickToBottom', () => {
  it('follows content while it grows, stops when the person scrolls up, follows again at the end', () => {
    const el = box(1000);
    const { result, rerender } = renderHook(({ n }) => useStickToBottom(n), { initialProps: { n: 1 } });
    result.current.ref(el);
    el.content = 1500;
    rerender({ n: 2 });
    expect(el.scrollTop).toBe(1500);
    el.scrollTop = 400;
    el.dispatchEvent(new Event('scroll'));
    el.content = 2000;
    rerender({ n: 3 });
    expect(el.scrollTop).toBe(400);
    el.scrollTop = 1800;
    el.dispatchEvent(new Event('scroll'));
    el.content = 2400;
    rerender({ n: 4 });
    expect(el.scrollTop).toBe(2400);
  });

  it('never moves a view that is not live, and follows once it turns live', () => {
    const el = box(1000);
    const { result, rerender } = renderHook(({ n, live }) => useStickToBottom(n, live), { initialProps: { n: 1, live: false } });
    result.current.ref(el);
    rerender({ n: 2, live: false });
    expect(el.scrollTop).toBe(0);
    el.content = 1200;
    rerender({ n: 3, live: true });
    expect(el.scrollTop).toBe(1200);
  });
});
