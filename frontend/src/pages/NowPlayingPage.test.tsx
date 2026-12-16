// @vitest-environment jsdom
/**
 * 9.0 "Encore" — the full-screen player's contracts: toggles say their state
 * (aria-pressed, the repeat-one marker), the panel tabs are a real tablist
 * driven by arrow keys, Up next (a drawer since 2026-12-15) lists what plays
 * next (no Tune chips since 1.20), the sleep timer's button names how long
 * is left, lyrics have an empty state,
 * and the two "More options" buttons keep their order (the song menu first,
 * the playback options last — tutorials and e2e specs rely on it).
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/audio/engine', () => ({
  audioEngine: { load: vi.fn(), preloadNext: vi.fn(), pause: vi.fn(), play: vi.fn(), seek: vi.fn(), setOutputDevice: vi.fn(async () => true) },
  orderedSources: () => [],
}));
vi.mock('@/services/media-session', () => ({
  setMediaHandlers: vi.fn(), updateMediaMetadata: vi.fn(), updatePlaybackState: vi.fn(), updatePositionState: vi.fn(),
}));
vi.mock('@/services/native', () => ({ checkNotificationOnFirstPlay: vi.fn(), haptic: vi.fn(), isNativePlatform: () => false, platformName: () => 'web' }));
vi.mock('@/services/personalization/updater', () => ({
  recordComplete: vi.fn(), recordPlay: vi.fn(), recordQueueAdd: vi.fn(), recordSkip: vi.fn(), recordFavorite: vi.fn(), softMuteArtist: vi.fn(),
}));
vi.mock('@/utils/color', () => ({ extractAverageColor: vi.fn(async () => null), extractVibrantColor: vi.fn(async () => null), applyArtColor: vi.fn() }));
vi.mock('@/utils/wakeLock', () => ({ acquireWakeLock: vi.fn(async () => undefined), releaseWakeLock: vi.fn() }));
vi.mock('@/components/SongCanvas', () => ({
  useSongCanvas: () => ({
    video: null, src: null, hasVideo: false, off: false, toggle: vi.fn(), markFailed: vi.fn(),
    quality: { height: null, label: null, options: [], best: null, preference: 'auto', setPreference: vi.fn(), decoded: null, noteDecoded: vi.fn() },
  }),
  SongCanvas: () => <img alt="" className="vx-np-art-img" />,
  SongCanvasBackdrop: () => null,
}));
const lyricsHook = vi.fn((_song: unknown) => ({ data: null as unknown, isLoading: false }));
vi.mock('@/features/lyrics/useSyncedLyrics', () => ({ useSyncedLyrics: (song: unknown) => lyricsHook(song) }));

import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { makeSong } from '@/__fixtures__/songs';
// The dotted card has its own browser spec (e2e/dotted-player.spec.ts): WebGL and canvases don't draw here.
vi.mock('@/features/player/DottedPlayer', () => ({ default: () => <div data-testid="dots"><i role="slider" aria-label="Seek" aria-valuenow={0} /></div> }));
import NowPlayingPage from './NowPlayingPage';

const now = makeSong('now', { title: 'Neeli Megham' });
const listed = makeSong('a', { title: 'Alpha' });

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/now-playing']}>
        <NowPlayingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  lyricsHook.mockImplementation(() => ({ data: null, isLoading: false }));
  usePlayerStore.setState({ queue: [now, listed], index: 0, isPlaying: false, shuffle: false, repeat: 'off', sleepAt: null, sleepAfterTrack: false, sleepSongsLeft: 0 });
  useSettingsStore.setState({ dottedPlayer: false });
});
afterEach(cleanup);

// The first mount pulls the whole player (song menu, sheets) — give it room on a busy machine.
describe('NowPlayingPage', { timeout: 20_000 }, () => {
  it('names the song in a heading and says every toggle’s state in words', () => {
    usePlayerStore.setState({ shuffle: true, repeat: 'one' });
    mount();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Neeli Megham');
    expect(screen.getByRole('button', { name: 'Shuffle on' }).getAttribute('aria-pressed')).toBe('true');
    const repeat = screen.getByRole('button', { name: 'Repeat: one' });
    expect(repeat.getAttribute('aria-pressed')).toBe('true');
    expect(repeat.querySelector('.vx-np-repeat-one')?.textContent).toBe('1');
    expect(screen.getByRole('button', { name: 'Play' }).className).toContain('vx-np-play');
    // The liquid waveform scrubber is a slider with the time in words.
    expect(screen.getByRole('slider', { name: 'Seek' })).toBeTruthy();
  });

  it('names its two menus apart: "More options" is the song menu, "Player tools" opens playback (10.1)', () => {
    mount();
    const more = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label="More options"]'));
    expect(more.length).toBe(1);
    expect(more[0].getAttribute('aria-haspopup')).toBe('menu');
    const tools = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label="Player tools"]'));
    expect(tools.length).toBe(1);
    fireEvent.click(tools[0]);
    const sheet = screen.getByRole('dialog', { name: 'Playback' });
    expect(within(sheet).getByText('Share this moment')).toBeTruthy();
    expect(within(sheet).getByRole('group', { name: 'Sleep timer' })).toBeTruthy();
  });

  it('panel tabs are a tablist: arrow keys move the selection and the focus', () => {
    mount();
    const tabs = screen.getAllByRole('tab');
    // 2026-12-15 — lyrics lead the glass sheet; Up next is a drawer of its own.
    expect(tabs.map((t) => t.textContent)).toEqual(['Lyrics', 'Credits', 'Together']);
    const lyricsTab = screen.getByRole('tab', { name: 'Lyrics' });
    expect(lyricsTab.getAttribute('aria-selected')).toBe('true');
    expect(lyricsTab.getAttribute('aria-controls')).toBe('vx-np-panel-lyrics');
    expect(tabs[1].getAttribute('tabindex')).toBe('-1');
    expect(screen.getByRole('tabpanel', { name: 'Lyrics' })).toBeTruthy();
    // No lyrics from any source: a calm empty state, not a blank panel.
    expect(screen.getByText('No lyrics for this song yet')).toBeTruthy();
    lyricsTab.focus();
    fireEvent.keyDown(lyricsTab, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Credits' }));
    expect(screen.getByRole('tab', { name: 'Credits' }).getAttribute('aria-selected')).toBe('true');
    // 1.13 — Together is the last tab: Listen Together, from inside the player.
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Credits' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Together' }).getAttribute('aria-selected')).toBe('true');
  });

  it('Up next is a drawer: what plays next, a song you added first, each with a Remove button', () => {
    act(() => usePlayerStore.getState().enqueue(makeSong('hand', { title: 'Mine' })));
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Up next' }));
    const drawer = screen.getByRole('dialog', { name: 'Up next' });
    const rows = within(drawer).getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(rows[0]).toContain('Mine');
    expect(within(drawer).queryByRole('group', { name: 'Tune this queue' })).toBeNull();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Remove Mine from the queue' }));
    expect(usePlayerStore.getState().queue.map((s) => s.title)).not.toContain('Mine');
  });

  it('the sleep timer button names how long is left, and opens its own sheet', () => {
    usePlayerStore.setState({ sleepSongsLeft: 3 });
    mount();
    const button = screen.getByRole('button', { name: 'Sleep timer: stops after 3 songs' });
    expect(button.className).toContain('is-on');
    fireEvent.click(button);
    const sheet = screen.getByRole('dialog', { name: 'Sleep timer' });
    expect(within(sheet).getByRole('status').textContent).toBe('Playback stops after 3 songs.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel sleep timer' }));
    expect(usePlayerStore.getState().sleepSongsLeft).toBe(0);
  });

  it('synced lyrics land on the Lyrics tab by themselves', () => {
    lyricsHook.mockImplementation(() => ({ data: { synced: [{ t: 0, text: 'first line' }, { t: 4, text: 'second line' }], plain: null, source: 'upstream' }, isLoading: false }));
    mount();
    expect(screen.getByRole('tab', { name: 'Lyrics' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('second line')).toBeTruthy();
  });

  it('the dotted card: a sideways swipe changes the song, a drag along its scrubber does not', async () => {
    useSettingsStore.setState({ dottedPlayer: true });
    mount();
    const dots = await screen.findByTestId('dots');
    expect(document.querySelector('.vx-np-art')).toBeNull();
    const drag = (el: Element) => {
      fireEvent.touchStart(el, { touches: [{ clientX: 300, clientY: 100 }] });
      fireEvent.touchMove(el, { touches: [{ clientX: 150, clientY: 104 }] });
      fireEvent.touchEnd(el, { changedTouches: [{ clientX: 150, clientY: 104 }] });
    };
    drag(within(dots).getByRole('slider'));
    expect(usePlayerStore.getState().index).toBe(0);
    drag(dots);
    expect(usePlayerStore.getState().index).toBe(1);
  });
});
