// @vitest-environment jsdom
/** 1.28 — Flow while the video search is down: "try again" stays on screen, and the tries it makes by itself get rarer. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const search = vi.fn();
vi.mock('@/services/api/videos', () => ({ getVideo: vi.fn(async () => null), searchVideosPage: (...a: unknown[]) => search(...a) }));
vi.mock('@/features/home/useDailyMix', () => ({ useDailyMix: () => ({ data: undefined }) }));
vi.mock('@/features/home/useHomeShelves', () => ({ useTrendingNow: () => ({ data: undefined }) }));

import { useSettingsStore } from '@/store/settingsStore';
import { useFlowReels } from './useFlowReels';

let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  search.mockReset();
  search.mockResolvedValue(null);
  useSettingsStore.setState({ pinnedLanguages: ['telugu'], mutedLanguages: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

it('keeps saying so while it tries again, less and less often, and not while hidden', async () => {
  const { result } = renderHook(() => useFlowReels());
  await pass(10_000);
  expect(result.current).toMatchObject({ failed: true, loading: false, done: true });

  // A try of its own that is still out does not bring the spinner back.
  const out: Array<(v: null) => void> = [];
  search.mockClear();
  search.mockImplementation(() => new Promise((r) => { out.push(r); }));
  await pass(15_000);
  expect(search).toHaveBeenCalled();
  expect(result.current).toMatchObject({ failed: true, loading: false });
  search.mockResolvedValue(null);
  await act(async () => out.forEach((r) => r(null)));

  // Hidden: nothing is asked however long it lasts; back on screen, it asks at once.
  hidden = true;
  search.mockClear();
  await pass(3_600_000);
  expect(search).not.toHaveBeenCalled();
  hidden = false;
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  expect(search).toHaveBeenCalled();
});

it('fills in by itself when the search answers again', async () => {
  const { result } = renderHook(() => useFlowReels());
  await pass(10_000);
  expect(result.current.failed).toBe(true);
  let n = 0;
  search.mockImplementation(async (q: string) => ({
    total: 10,
    results: [{ id: `${q}${(n += 1)}`, title: `Reel ${n} ${q}`, subtitle: 'Singer', language: 'Telugu', year: '2024', duration: 200, thumbnail: null, streamUrl: null, previewUrl: `https://v/${n}.mp4`, songIds: [], artists: [] }],
  }));
  await pass(15_000);
  expect(result.current.failed).toBe(false);
  expect(result.current.reels.length).toBeGreaterThan(0);
});
