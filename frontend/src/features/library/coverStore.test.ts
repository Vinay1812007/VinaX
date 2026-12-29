// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/personalization/updater', () => ({ recordFavorite: vi.fn(), recordDislike: vi.fn(), recordPlaylistAdd: vi.fn() }));

import { useLibraryStore } from '@/store/libraryStore';
import { applyBackup, createBackup, parseBackup } from '@/features/settings/backup';
import { PHOTO_MAX, PHOTOS_MAX } from './cover';

const lib = () => useLibraryStore.getState();
const list = (id: string, over = {}) => ({ id, name: id, createdAt: 1, songs: [], ...over });
const photo = (n: number) => `data:image/jpeg;base64,${'A'.repeat(n - 23)}`;

beforeEach(() => {
  localStorage.clear();
  useLibraryStore.setState({ collections: [list('a'), list('b')] });
});

describe('a playlist’s cover and folder', () => {
  it('are set and taken off again', () => {
    expect(lib().setCollectionCover('a', { tone: 2, title: 'Hi' })).toBe(true);
    lib().setCollectionFolder('a', ' Gym ');
    lib().setCollectionFolder('b', 'gym');
    expect(lib().collections[0]).toMatchObject({ cover: { tone: 2, title: 'Hi' }, folder: 'Gym' });
    expect(lib().collections[1].folder).toBe('Gym');
    lib().renameFolder('Gym', 'gym time');
    expect(lib().collections.map((c) => c.folder)).toEqual(['gym time', 'gym time']);
    lib().renameFolder('gym time', null);
    lib().setCollectionCover('a', null);
    expect(lib().collections[0]).not.toHaveProperty('folder');
    expect(lib().collections[0]).not.toHaveProperty('cover');
  });

  it('refuses the photo that would be too much for the account copy, and changes nothing', () => {
    const full = Math.floor(PHOTOS_MAX / PHOTO_MAX);
    useLibraryStore.setState({ collections: Array.from({ length: full + 1 }, (_, i) => list(`p${i}`)) });
    for (let i = 0; i < full; i++) expect(lib().setCollectionCover(`p${i}`, { photo: photo(PHOTO_MAX) })).toBe(true);
    expect(lib().setCollectionCover(`p${full}`, { photo: photo(PHOTO_MAX) })).toBe(false);
    expect(lib().collections[full]).not.toHaveProperty('cover');
    expect(lib().setCollectionCover(`p${full}`, { tone: 1, title: '' })).toBe(true);
  });

  it('when two devices meet, the later edit’s details stay and all the songs do', () => {
    useLibraryStore.setState({ collections: [list('a', { name: 'New name', cover: { tone: 4, title: 'x' }, folder: 'Gym', editedAt: 200 })] });
    const phone = parseBackup(JSON.stringify(createBackup(['library'])));
    // This device still has the older copy.
    useLibraryStore.setState({ collections: [list('a', { name: 'Old name', editedAt: 100 })] });
    if (!('file' in phone)) throw new Error('unreadable');
    applyBackup(phone, { mode: 'merge', categories: ['library'] });
    const kept = JSON.parse(localStorage.getItem('vinax.library.v1') ?? '{}').state.collections;
    expect(kept).toMatchObject([{ id: 'a', name: 'New name', cover: { tone: 4, title: 'x' }, folder: 'Gym', editedAt: 200 }]);
  });
});
