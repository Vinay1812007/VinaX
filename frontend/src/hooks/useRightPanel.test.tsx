// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useRightPanel } from './useRightPanel';

/** A window `width` wide, as far as min-width queries can tell. */
const setWidth = (width: number) =>
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (media: string) => ({ matches: width >= Number(/min-width: (\d+)px/.exec(media)?.[1] ?? 0), media, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });

beforeEach(() => {
  useSettingsStore.setState({ nowPlayingView: true });
  useUiStore.setState({ panelOpen: false });
});
afterEach(cleanup);

describe('the Now playing panel', () => {
  it.each([390, 820])('never shows on a %ipx window, so nothing in it is fetched', (w) => {
    setWidth(w);
    const { result } = renderHook(() => useRightPanel());
    expect(result.current).toMatchObject({ available: false, visible: false });
  });

  it('opens on demand on a laptop, for this session only', () => {
    setWidth(1366);
    const { result } = renderHook(() => useRightPanel());
    expect(result.current).toMatchObject({ available: true, visible: false });
    act(() => result.current.open());
    expect(result.current.visible).toBe(true);
    act(() => result.current.close());
    expect(result.current.visible).toBe(false);
    expect(useSettingsStore.getState().nowPlayingView).toBe(true);
  });

  it('is open on a large window, and closing it is remembered', () => {
    setWidth(1600);
    const { result } = renderHook(() => useRightPanel());
    expect(result.current.visible).toBe(true);
    act(() => result.current.close());
    expect(result.current.visible).toBe(false);
    expect(useSettingsStore.getState().nowPlayingView).toBe(false);
  });
});
