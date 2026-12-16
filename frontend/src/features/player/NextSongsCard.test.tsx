// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';

vi.mock('@/services/audio/engine', () => ({ audioEngine: { load: vi.fn(), preloadNext: vi.fn(), pause: vi.fn(), play: vi.fn(), seek: vi.fn() }, orderedSources: () => [] }));
vi.mock('@/services/media-session', () => ({ setMediaHandlers: vi.fn(), updateMediaMetadata: vi.fn(), updatePlaybackState: vi.fn(), updatePositionState: vi.fn() }));
vi.mock('@/services/native', () => ({ checkNotificationOnFirstPlay: vi.fn(), haptic: vi.fn(), isNativePlatform: () => false, platformName: () => 'web' }));

import { usePlayerStore } from '@/store/playerStore';
import { NEXT_SONGS, NextSongsCard } from './NextSongsCard';

function song(id: string): Song {
  return { kind: 'song', id, title: `Title ${id}`, subtitle: 'Artist', artists: [{ id: 'ar', name: 'Artist' }], album: { id: 'a', name: 'A' }, images: [], audio: [], duration: 200, language: 'telugu', year: '2026', explicit: false, hasLyrics: false, playCount: 0 } as unknown as Song;
}

describe('the next songs on Now Playing', () => {
  const playAt = vi.fn();
  beforeEach(() => {
    playAt.mockReset();
    usePlayerStore.setState({ queue: ['a', 'b', 'c', 'd', 'e', 'f'].map(song), index: 1, autoplayLoading: false, playAt } as never);
  });
  afterEach(cleanup);

  it('shows the next three after the one playing, and a tap jumps to that song', () => {
    const onOpenQueue = vi.fn();
    render(<NextSongsCard onOpenQueue={onOpenQueue} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(NEXT_SONGS);
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('Title c'), expect.stringContaining('Title d'), expect.stringContaining('Title e')]);
    fireEvent.click(screen.getByText('Title d'));
    expect(playAt).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole('button', { name: 'See all' }));
    expect(onOpenQueue).toHaveBeenCalled();
  });

  it('says Autoplay is choosing at the end of the queue, and shows nothing when nothing is coming', () => {
    usePlayerStore.setState({ index: 5, autoplayLoading: true } as never);
    const { rerender, container } = render(<NextSongsCard onOpenQueue={() => undefined} />);
    expect(screen.getByRole('status').textContent).toContain('Autoplay is picking your next songs');
    usePlayerStore.setState({ autoplayLoading: false } as never);
    rerender(<NextSongsCard onOpenQueue={() => undefined} />);
    expect(container.innerHTML).toBe('');
  });
});
