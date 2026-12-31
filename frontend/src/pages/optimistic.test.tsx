// @vitest-environment jsdom
/** Following and shared playlists answer a press at once, and take it back when the server says no. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';
import type { PublicProfile } from '@/services/social/api';

const api = vi.hoisted(() => ({ setFollow: vi.fn(), getFollowing: vi.fn(), getProfile: vi.fn(), putMyProfile: vi.fn(), getMyProfile: vi.fn(), getSharedPlaylist: vi.fn(), collabAdd: vi.fn(), collabRemove: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/api', async (orig) => ({ ...(await orig<typeof import('@/services/social/api')>()), ...api }));
vi.mock('@/store/toastStore', async (orig) => ({ ...(await orig<typeof import('@/store/toastStore')>()), toast }));
vi.mock('@/services/audio/engine', () => ({ audioEngine: { load: vi.fn(), preloadNext: vi.fn(), pause: vi.fn(), play: vi.fn(), seek: vi.fn() }, orderedSources: () => [] }));
vi.mock('@/services/media-session', () => ({ setMediaHandlers: vi.fn(), updateMediaMetadata: vi.fn(), updatePlaybackState: vi.fn(), updatePositionState: vi.fn() }));
vi.mock('@/services/native', () => ({ checkNotificationOnFirstPlay: vi.fn(), haptic: vi.fn(), isNativePlatform: () => false, platformName: () => 'web' }));
const song = (id: string): Song => ({ kind: 'song', id, title: `Song ${id}`, subtitle: 'Anirudh', artists: [], album: null, images: [], audio: [], duration: 200, language: 'telugu', year: '2026' }) as unknown as Song;
vi.mock('@/services/api/saavn', () => ({ getSong: async (id: string) => song(id), searchSongs: async () => [song('new')] }));
vi.mock('@/services/auth/google', () => ({ currentAccount: () => ({ session: 's', user: { name: 'Asha' } }), onAccountChange: () => () => undefined }));

import { useSocialStore } from '@/features/social/store';
import { PeopleYouFollow } from '@/features/social/PeopleYouFollow';
import { ProfileSettings } from '@/features/social/ProfileSettings';
import ProfilePage from './ProfilePage';
import SharedPlaylistPage from './SharedPlaylistPage';

const person = (handle: string, over: Partial<PublicProfile> = {}): PublicProfile => ({ handle, name: handle.toUpperCase(), picture: null, bio: null, public: true, topArtists: [], topLanguages: [], recentLikes: [], badges: [], nowPlaying: null, updatedAt: '2026-12-31T00:00:00Z', ...over });
const mount = (at: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/u/:handle" element={<ProfilePage />} />
          <Route path="/people" element={<PeopleYouFollow />} />
          <Route path="/settings" element={<ProfileSettings />} />
          <Route path="/p/:id" element={<SharedPlaylistPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
/** A server answer held back until the test lets it go. */
function held<T>() {
  let ok!: (v: T) => void, no!: (e: Error) => void;
  const promise = new Promise<T>((a, b) => { ok = a; no = b; });
  return { promise, ok: (v: T) => act(async () => ok(v)), no: () => act(async () => no(new Error('offline'))) };
}

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset();
  toast.mockReset();
  useSocialStore.setState({ profile: person('me'), following: [], loadedAt: Date.now(), busy: false, error: null });
});
afterEach(cleanup);

describe('follow', () => {
  it('shows Following before the server answers', async () => {
    let following = false;
    api.getProfile.mockImplementation(async () => person('ravi', { following }));
    api.getFollowing.mockResolvedValue([person('ravi')]);
    const answer = held<boolean>();
    api.setFollow.mockReturnValue(answer.promise);
    mount('/u/ravi');
    fireEvent.click(await screen.findByRole('button', { name: 'Follow' }));
    expect(await screen.findByRole('button', { name: 'Following' })).toBeTruthy();
    expect(toast).not.toHaveBeenCalled();
    following = true;
    await answer.ok(true);
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Following RAVI'));
    expect(screen.getByRole('button', { name: 'Following' })).toBeTruthy();
  });

  it('goes back to Follow, and says so, when it did not work', async () => {
    api.getProfile.mockImplementation(async () => person('ravi', { following: false }));
    const answer = held<boolean>();
    api.setFollow.mockReturnValue(answer.promise);
    mount('/u/ravi');
    fireEvent.click(await screen.findByRole('button', { name: 'Follow' }));
    await screen.findByRole('button', { name: 'Following' });
    await answer.no();
    await screen.findByRole('button', { name: 'Follow' });
    expect(toast).toHaveBeenCalledWith('Could not follow RAVI right now');
  });

  it('takes an unfollowed person off the list at once, and back when it did not work', async () => {
    useSocialStore.setState({ following: [person('ravi'), person('sita')] });
    const answer = held<boolean>();
    api.setFollow.mockReturnValue(answer.promise);
    mount('/people');
    fireEvent.click(screen.getByRole('button', { name: 'Unfollow RAVI' }));
    await waitFor(() => expect(screen.queryByText('RAVI')).toBeNull());
    expect(screen.getByText('SITA')).toBeTruthy();
    await answer.no();
    expect(await screen.findByText('RAVI')).toBeTruthy();
  });
});

it('a profile switch moves at once, and back when it did not save', async () => {
  const answer = held<PublicProfile>();
  api.putMyProfile.mockReturnValue(answer.promise);
  mount('/settings');
  const toggle = () => screen.getByRole('switch', { name: 'Visible to everyone' });
  expect(toggle().getAttribute('aria-checked')).toBe('true');
  fireEvent.click(toggle());
  await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('false'));
  await answer.no();
  await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('true'));
  expect(toast).toHaveBeenCalledWith(expect.stringContaining('did not save'));
});

describe('shared playlist', () => {
  const playlist = (ids: string[], version = 1) => ({ playlist: { id: 'p1', name: 'Party', description: null, songs: ids.map((id) => ({ id })), public: true, collab: true, version, mine: true }, canEdit: true });

  it('adds and removes at once, and undoes what the server refused', async () => {
    api.getSharedPlaylist.mockResolvedValue(playlist(['a', 'b']));
    mount('/p/p1?token=t');
    const remove = await screen.findByRole('button', { name: 'Remove Song a' });
    const gone = held<unknown>();
    api.collabRemove.mockReturnValue(gone.promise);
    fireEvent.click(remove);
    expect(screen.queryByRole('button', { name: 'Remove Song a' })).toBeNull();
    await gone.no();
    expect(screen.getByRole('button', { name: 'Remove Song a' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search songs'), { target: { value: 'new' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const add = held<unknown>();
    api.collabAdd.mockReturnValue(add.promise);
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
    expect(screen.getByRole('button', { name: 'Remove Song new' })).toBeTruthy();
    api.getSharedPlaylist.mockResolvedValue(playlist(['a', 'b', 'new'], 2));
    await add.ok({});
    expect(toast).toHaveBeenCalledWith('Added Song new');
    // The new version is looked up while the old songs stay on screen, and nothing shows twice.
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Remove Song/ })).toHaveLength(3));
  });
});
