import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Song } from '@/types';
import { KEYS } from '@/constants/storage-keys';
import { recordDislike, recordFavorite, recordPlaylistAdd } from '@/services/personalization/updater';
import { findDuplicates } from '@/features/library/duplicates';
import { pruneTrash, type TrashEntry } from '@/features/library/trash';
import { cleanCover, photosSize, PHOTOS_MAX, type PlaylistCover } from '@/features/library/cover';
import { cleanFolder, folderNamed } from '@/features/library/folders';
import { normalizeTags } from '@/features/library/tags';
import { guardedLocalStorage } from '@/services/storage/local';
import { requireAccount } from '@/services/auth/gate';
import { normalizeIdentityText } from '@/services/recommendation/identityCore';

/** Derived indexes for O(1) membership checks. */
let _favIds = new Set<string>();
let _savedIds = new Set<string>();
let _hiddenIds = new Set<string>();

/**
 * Rebuild every derived index from the state snapshot passed in. The previous
 * signature accepted an optional `hiddenSongIds` and, when a caller (favorite
 * or saved toggle) omitted it, `_hiddenIds` was silently reset to the empty
 * set — so hidden songs would re-appear in shelves and the unlimited feed
 * until reload (audit finding H1). Callers must now pass the FULL snapshot
 * or the compiler will flag it.
 */
/** Normalised artist name for the never-play list. */
export function artistKey(name: string): string {
  // 7.2.0 — Unicode-safe (the shared identity fold): Latin accents fold as
  // before, so existing keys are unchanged, but a name written in an Indic
  // script keeps its letters and vowel signs. It used to reduce to '' — an
  // artist credited in Telugu, Hindi or Tamil script could not be hidden.
  return normalizeIdentityText(name).replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** v5.12.0 — true when a song is hidden outright or credited to a never-play artist. */
export function isSongBlocked(song: Song, state: { hiddenSongIds: string[]; hiddenArtists: string[] }): boolean {
  if (state.hiddenSongIds.includes(song.id)) return true;
  if (!state.hiddenArtists.length) return false;
  const names = [...song.artists.map((a) => a.name), ...song.subtitle.split(',')].map(artistKey).filter(Boolean);
  return names.some((n) => state.hiddenArtists.includes(n));
}

function rebuildIndexes(state: { favorites: Song[]; saved: SavedEntity[]; hiddenSongIds: string[] }) {
  _favIds = new Set(state.favorites.map(s => s.id));
  _savedIds = new Set(state.saved.map(e => e.id));
  _hiddenIds = new Set(state.hiddenSongIds);
}

/** Songs put back where they were taken from, first place first so later places stay right. */
function putBack(list: Song[], entries: RemovedEntry[]): Song[] {
  const songs = [...list];
  const present = new Set(songs.map((s) => s.id));
  for (const e of [...entries].sort((a, b) => a.index - b.index)) {
    if (present.has(e.song.id)) continue;
    present.add(e.song.id);
    songs.splice(Math.min(e.index, songs.length), 0, e.song);
  }
  return songs;
}

export interface LocalCollection {
  id: string;
  name: string;
  createdAt: number;
  songs: Song[];
  /** v5.17.0 — pinned collections list first in the Library. */
  pinned?: boolean;
  /** v5.17.0 — optional blurb shown under the name. */
  description?: string;
  /** v5.17.0 — optional glyph shown on the Library tile. */
  emoji?: string;
  /** v5.19.0 — lower-case labels (max 8, 24 chars each) the Library can filter by. */
  tags?: string[];
  /** The playlist's own cover; without one it shows its songs' artworks. */
  cover?: PlaylistCover;
  /** The folder it is shown in, by name (features/library/folders.ts). */
  folder?: string;
  /** When its name, cover, folder, tags, pin or description last changed: of two devices' copies, the later one's details stay. */
  editedAt?: number;
}

function inFolder(c: LocalCollection, folder: string | null): LocalCollection {
  const { folder: _old, ...rest } = c;
  void _old;
  return { ...rest, ...(folder ? { folder } : {}), editedAt: Date.now() };
}

/** v5.17.0 — editable metadata beyond the name. */
export interface CollectionMeta {
  description?: string;
  emoji?: string;
}

export type { TrashEntry };

/** v6.1.0 — a song taken out of a collection, with where it sat (for undo). */
export interface RemovedEntry {
  song: Song;
  index: number;
}

/** v5.17.0 — pinned first (stable), otherwise the stored order. */
export function orderCollections(collections: LocalCollection[]): LocalCollection[] {
  return [...collections.filter((c) => c.pinned), ...collections.filter((c) => !c.pinned)];
}

export interface SavedEntity {
  id: string;
  /** 'podcast' (1.11) — a followed show. */
  kind: 'album' | 'artist' | 'playlist' | 'podcast';
  title: string;
  subtitle: string;
  image: string | null;
  savedAt: number;
}

/**
 * 1.11 — a saved album, artist, playlist or podcast the listener removed, and
 * when. The account sync merges two devices' libraries as a union; without
 * this, an unfollow on one device came back from the other's copy. The merge
 * drops a saved entry whose removal is newer than its save.
 */
export interface UnsavedMark {
  id: string;
  kind: SavedEntity['kind'];
  at: number;
}

/** Where a saved item opens: `/album/<id>`, `/artist/<id>`, `/playlist/<id>` or `/podcast/<id>` (the podcast page reads a bare id too). */
export function savedPath(e: Pick<SavedEntity, 'id' | 'kind'> & { title?: string }): string {
  return `/${e.kind}/${e.id}`;
}

/** How many removals are remembered, and for how long. */
export const UNSAVED_MAX = 500;
export const UNSAVED_DAYS = 180;

/** Keep the newest mark per item, drop old ones, cap the list. */
export function pruneUnsaved(marks: readonly UnsavedMark[], now = Date.now()): UnsavedMark[] {
  const cutoff = now - UNSAVED_DAYS * 86_400_000;
  const best = new Map<string, UnsavedMark>();
  for (const m of marks) {
    if (!m || typeof m.id !== 'string' || typeof m.at !== 'number' || m.at < cutoff) continue;
    const key = `${m.kind}:${m.id}`;
    const had = best.get(key);
    if (!had || had.at < m.at) best.set(key, m);
  }
  return [...best.values()].sort((a, b) => b.at - a.at).slice(0, UNSAVED_MAX);
}


export interface LibraryState {
  favorites: Song[];
  collections: LocalCollection[];
  saved: SavedEntity[];
  /** 1.11 — recent removals from `saved`, so a sync merge does not bring them back. */
  unsaved: UnsavedMark[];
  hiddenSongIds: string[];
  /** v5.12.0 — Listen Later: a lightweight 'save for later' queue, separate from favorites. */
  later: Song[];
  /** v5.12.0 — artists the listener never wants to hear (normalised lower-case names). */
  hiddenArtists: string[];
  /** v5.17.0 — recently deleted collections, newest first; kept 7 days, max 20. */
  trash: TrashEntry[];

  toggleFavorite(song: Song): void;
  isFavorite(id: string): boolean;
  clearFavorites(): void;
  /** v7.0.0 — put favourites back (Undo): merged ahead of nothing, behind whatever was liked since, index rebuilt. */
  restoreFavorites(songs: Song[]): void;
  /** Take many likes back at once; what went, with its place, so it can be undone. */
  removeFavorites(ids: string[]): RemovedEntry[];
  /** Put them back where they were (undo). */
  reinsertFavorites(entries: RemovedEntry[]): void;
  toggleSaved(entity: Omit<SavedEntity, 'savedAt'>): void;
  isSaved(id: string): boolean;
  /** Hide or un-hide one song. With the song itself (8.5.0), hiding also teaches the taste profile a dislike. */
  toggleHidden(songId: string, song?: Song): void;
  isHidden(id: string): boolean;
  createCollection(name: string): string;
  deleteCollection(id: string): void;
  addToCollection(collectionId: string, song: Song): void;
  removeFromCollection(collectionId: string, songId: string): void;
  renameCollection(id: string, name: string): void;
  moveInCollection(collectionId: string, from: number, to: number): void;
  /** v5.17.0 — pin / unpin a collection so it lists first. */
  togglePinCollection(id: string): void;
  /** v5.17.0 — bring a trashed collection back (no-op when it expired). */
  restoreCollection(id: string): void;
  /** v5.17.0 — empty the recently-deleted list for good. */
  purgeTrash(): void;
  /** v5.17.0 — drop repeated songs, keeping the first occurrence; returns how many were removed. */
  dedupeCollection(id: string): number;
  /** v5.17.0 — set description / emoji (empty strings clear the field). */
  updateCollectionMeta(id: string, meta: CollectionMeta): void;
  /** v5.19.0 — replace a collection's tags (normalised; an empty list clears the field). */
  setCollectionTags(id: string, tags: string[] | string): void;
  /** A cover of its own, or null for the artworks. False when the photos would be too much for the account's sync. */
  setCollectionCover(id: string, cover: PlaylistCover | null): boolean;
  /** Into a folder (made by being named), or null: out of it. */
  setCollectionFolder(id: string, folder: string | null): void;
  /** Every playlist of a folder moves to the new name; null empties the folder. */
  renameFolder(from: string, to: string | null): void;
  /** v6.1.0 — add many songs (already-present ids are skipped); returns how many were added. */
  addManyToCollection(collectionId: string, songs: Song[]): number;
  /** v6.1.0 — remove many songs; returns the removed entries with their positions so the edit can be undone. */
  removeManyFromCollection(collectionId: string, songIds: string[]): RemovedEntry[];
  /** v6.1.0 — put removed entries back at their original positions (undo). */
  restoreToCollection(collectionId: string, entries: RemovedEntry[]): void;
  toggleLater(song: Song): void;
  isLater(id: string): boolean;
  toggleHiddenArtist(name: string): void;
  isArtistHidden(song: Song): boolean;
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      favorites: [],
      collections: [],
      saved: [],
      unsaved: [],
      hiddenSongIds: [],
      later: [],
      hiddenArtists: [],
      trash: [],
      toggleLater: (song) => {
        if (!requireAccount('save', () => get().toggleLater(song))) return;
        const has = get().later.some((s) => s.id === song.id);
        set({ later: has ? get().later.filter((s) => s.id !== song.id) : [song, ...get().later].slice(0, 500) });
      },
      isLater: (id) => get().later.some((s) => s.id === id),
      toggleHiddenArtist: (name) => {
        const key = artistKey(name);
        if (!key) return;
        const list = get().hiddenArtists;
        set({ hiddenArtists: list.includes(key) ? list.filter((a) => a !== key) : [...list, key] });
      },
      isArtistHidden: (song) => isSongBlocked(song, get()),
      toggleFavorite: (song) => {
        // 13.9 — likes live in the account: a visitor browsing signed out is asked to sign in first.
        if (!requireAccount('save', () => get().toggleFavorite(song))) return;
        if (!get().favorites.some((s) => s.id === song.id)) {
          void import('@/services/analytics/telemetry').then((m) => m.trackFavorite(song)).catch(() => undefined);
        }
        const { favorites, saved, hiddenSongIds } = get();
        const exists = favorites.some((s) => s.id === song.id);
        recordFavorite(song, !exists);
        // 9.1.0 — a like tells the shared exposure ledger that repetition is
        // WANTED for this song: it stops being cooled and pays a fraction of the
        // usual recent-exposure cost (./services/recommendation/exposure.ts).
        if (!exists) void import('@/services/recommendation/exposure').then((m) => m.recordExposure([song], 'liked')).catch(() => undefined);
        const newFavorites = exists ? favorites.filter((s) => s.id !== song.id) : [song, ...favorites];
        // Index first, then `set`: subscribers re-render inside `set`, and one
        // that asks isFavorite() must already see the new answer.
        rebuildIndexes({ favorites: newFavorites, saved, hiddenSongIds });
        set({ favorites: newFavorites });
      },
      isFavorite: (id) => _favIds.has(id),
      clearFavorites: () => {
        const { saved, hiddenSongIds } = get();
        rebuildIndexes({ favorites: [], saved, hiddenSongIds });
        set({ favorites: [] });
      },
      restoreFavorites: (songs) => {
        const { favorites, saved, hiddenSongIds } = get();
        const seen = new Set<string>();
        const merged = [...favorites, ...songs].filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
        rebuildIndexes({ favorites: merged, saved, hiddenSongIds });
        set({ favorites: merged });
      },
      removeFavorites: (ids) => {
        const going = new Set(ids);
        const { favorites, saved, hiddenSongIds } = get();
        const removed = favorites.flatMap((song, index) => (going.has(song.id) ? [{ song, index }] : []));
        if (!removed.length) return [];
        const kept = favorites.filter((s) => !going.has(s.id));
        for (const r of removed) recordFavorite(r.song, false);
        rebuildIndexes({ favorites: kept, saved, hiddenSongIds });
        set({ favorites: kept });
        return removed;
      },
      reinsertFavorites: (entries) => {
        const { saved, hiddenSongIds } = get();
        const favorites = putBack(get().favorites, entries);
        for (const e of entries) recordFavorite(e.song, true);
        rebuildIndexes({ favorites, saved, hiddenSongIds });
        set({ favorites });
      },
      toggleSaved: (entity) => {
        if (!requireAccount('save', () => get().toggleSaved(entity))) return;
        const { saved, favorites, hiddenSongIds } = get();
        const exists = saved.some((e) => e.id === entity.id && e.kind === entity.kind);
        const now = Date.now();
        const newSaved = exists
            ? saved.filter((e) => !(e.id === entity.id && e.kind === entity.kind))
            : [{ ...entity, savedAt: now }, ...saved];
        const others = get().unsaved.filter((m) => !(m.id === entity.id && m.kind === entity.kind));
        const unsaved = exists ? pruneUnsaved([{ id: entity.id, kind: entity.kind, at: now }, ...others], now) : others;
        rebuildIndexes({ favorites, saved: newSaved, hiddenSongIds });
        set({ saved: newSaved, unsaved });
      },
      isSaved: (id) => _savedIds.has(id),
      toggleHidden: (songId, song) => {
        const { hiddenSongIds } = get();
        const hiding = !hiddenSongIds.includes(songId);
        if (song && song.id === songId) {
          recordDislike(song, hiding);
          if (hiding) {
            void import('@/services/analytics/telemetry').then((m) => m.trackDislike(song)).catch(() => undefined);
            // 9.1.0 — the exposure ledger holds it down everywhere too. (Hiding
            // is already a HARD rule in every filter; this is what makes the
            // dislike outlive an un-hide.)
            void import('@/services/recommendation/exposure').then((m) => m.recordExposure([song], 'disliked')).catch(() => undefined);
          }
        }
        const next = !hiding
          ? hiddenSongIds.filter((i) => i !== songId)
          : [songId, ...hiddenSongIds].slice(0, 500);
        set({ hiddenSongIds: next });
        _hiddenIds = new Set(next);
      },
      isHidden: (id) => _hiddenIds.has(id),
      createCollection: (name) => {
        // 13.9 — playlists live in the account; a visitor gets the sign-in sheet and no playlist.
        if (!requireAccount('save')) return '';
        const id = `col-${Date.now().toString(36)}`;
        set({
          collections: [...get().collections, { id, name, createdAt: Date.now(), songs: [] }],
        });
        return id;
      },
      deleteCollection: (id) => {
        const { collections, trash } = get();
        const victim = collections.find((c) => c.id === id);
        if (!victim) return;
        const now = Date.now();
        set({
          collections: collections.filter((c) => c.id !== id),
          trash: pruneTrash([{ collection: victim, deletedAt: now }, ...trash.filter((t) => t.collection.id !== id)], now),
        });
      },
      restoreCollection: (id) => {
        const { collections, trash } = get();
        const entry = pruneTrash(trash).find((t) => t.collection.id === id);
        const rest = trash.filter((t) => t.collection.id !== id);
        if (!entry) {
          set({ trash: rest });
          return;
        }
        const restored = collections.some((c) => c.id === id) ? collections : [...collections, entry.collection];
        set({ collections: restored, trash: rest });
      },
      purgeTrash: () => set({ trash: [] }),
      togglePinCollection: (id) =>
        set({ collections: get().collections.map((c) => (c.id === id ? { ...c, pinned: !c.pinned, editedAt: Date.now() } : c)) }),
      dedupeCollection: (id) => {
        const target = get().collections.find((c) => c.id === id);
        if (!target) return 0;
        const { unique, duplicates } = findDuplicates(target.songs);
        if (!duplicates.length) return 0;
        set({ collections: get().collections.map((c) => (c.id === id ? { ...c, songs: unique } : c)) });
        return duplicates.length;
      },
      updateCollectionMeta: (id, meta) =>
        set({
          collections: get().collections.map((c) => {
            if (c.id !== id) return c;
            const next: LocalCollection = { ...c, editedAt: Date.now() };
            if (meta.description !== undefined) {
              const d = meta.description.trim().slice(0, 280);
              if (d) next.description = d;
              else delete next.description;
            }
            if (meta.emoji !== undefined) {
              const e = meta.emoji.trim().slice(0, 8);
              if (e) next.emoji = e;
              else delete next.emoji;
            }
            return next;
          }),
        }),
      setCollectionTags: (id, tags) =>
        set({
          collections: get().collections.map((c) => {
            if (c.id !== id) return c;
            const clean = normalizeTags(tags);
            const next: LocalCollection = { ...c, editedAt: Date.now() };
            if (clean.length) next.tags = clean;
            else delete next.tags;
            return next;
          }),
        }),
      setCollectionCover: (id, cover) => {
        const clean = cover && cleanCover(cover);
        const collections = get().collections.map((c): LocalCollection => {
          if (c.id !== id) return c;
          const { cover: _old, ...rest } = c;
          void _old;
          return { ...rest, ...(clean ? { cover: clean } : {}), editedAt: Date.now() };
        });
        if (clean && 'photo' in clean && photosSize(collections) > PHOTOS_MAX) return false;
        set({ collections });
        return true;
      },
      setCollectionFolder: (id, folder) => {
        const all = get().collections;
        const name = folder && folderNamed(all, cleanFolder(folder));
        set({ collections: all.map((c) => (c.id === id ? inFolder(c, name || null) : c)) });
      },
      renameFolder: (from, to) => {
        const all = get().collections;
        // The folder's own old spelling does not hold the new one back ("gym" → "Gym").
        const name = to && folderNamed(all.filter((c) => c.folder !== from), cleanFolder(to));
        set({ collections: all.map((c) => (c.folder === from ? inFolder(c, name || null) : c)) });
      },
      addToCollection: (collectionId, song) => {
        if (!requireAccount('save', () => get().addToCollection(collectionId, song))) return;
        let added = false;
        set({
          collections: get().collections.map((c) => {
            if (c.id !== collectionId || c.songs.some((s) => s.id === song.id)) return c;
            added = true;
            return { ...c, songs: [...c.songs, song] };
          }),
        });
        // 8.5.0 — a song the listener files into their own playlist is a taste
        // signal. Bulk imports (addManyToCollection) are deliberately not: a
        // 200-song import would swamp the profile in one tap.
        if (added) {
          recordPlaylistAdd(song);
          void import('@/services/analytics/telemetry').then((m) => m.trackPlaylistAdd(song)).catch(() => undefined);
        }
      },
      addManyToCollection: (collectionId, songs) => {
        if (!requireAccount('save', () => void get().addManyToCollection(collectionId, songs))) return 0;
        let added = 0;
        set({
          collections: get().collections.map((c) => {
            if (c.id !== collectionId) return c;
            const have = new Set(c.songs.map((s) => s.id));
            const fresh: Song[] = [];
            for (const song of songs) {
              if (have.has(song.id)) continue;
              have.add(song.id);
              fresh.push(song);
            }
            added = fresh.length;
            return fresh.length ? { ...c, songs: [...c.songs, ...fresh] } : c;
          }),
        });
        return added;
      },
      removeManyFromCollection: (collectionId, songIds) => {
        const ids = new Set(songIds);
        const removed: RemovedEntry[] = [];
        set({
          collections: get().collections.map((c) => {
            if (c.id !== collectionId) return c;
            const kept: Song[] = [];
            c.songs.forEach((song, index) => {
              if (ids.has(song.id)) removed.push({ song, index });
              else kept.push(song);
            });
            return removed.length ? { ...c, songs: kept } : c;
          }),
        });
        return removed;
      },
      restoreToCollection: (collectionId, entries) =>
        set({
          collections: get().collections.map((c) => (c.id === collectionId ? { ...c, songs: putBack(c.songs, entries) } : c)),
        }),
      removeFromCollection: (collectionId, songId) =>
        set({
          collections: get().collections.map((c) =>
            c.id === collectionId ? { ...c, songs: c.songs.filter((s) => s.id !== songId) } : c,
          ),
        }),
      renameCollection: (id, name) =>
        set({ collections: get().collections.map((c) => (c.id === id ? { ...c, name, editedAt: Date.now() } : c)) }),
      moveInCollection: (collectionId, from, to) =>
        set({
          collections: get().collections.map((c) => {
            if (c.id !== collectionId) return c;
            const songs = [...c.songs];
            if (from < 0 || from >= songs.length || to < 0 || to >= songs.length) return c;
            const [m] = songs.splice(from, 1);
            songs.splice(to, 0, m);
            return { ...c, songs };
          }),
        }),
    }),
    {
      name: KEYS.library,
      storage: createJSONStorage(() => guardedLocalStorage),
      // v5.17.0 — expired "recently deleted" entries are pruned as the
      // persisted snapshot is merged in, so they never reach the page.
      merge: (persisted, current) => {
        const p = (persisted && typeof persisted === 'object' ? persisted : {}) as Partial<LibraryState>;
        // A list field that is not a list (damaged or hand-edited record) falls
        // back to the empty default instead of crashing the first `.some()`.
        const lists: Partial<LibraryState> = {};
        for (const key of ['favorites', 'collections', 'saved', 'unsaved', 'hiddenSongIds', 'later', 'hiddenArtists'] as const) {
          if (p[key] !== undefined && !Array.isArray(p[key])) delete p[key];
        }
        if (Array.isArray(p.collections)) lists.collections = p.collections.filter((c) => !!c && typeof c.id === 'string' && Array.isArray(c.songs));
        // pruneTrash also drops entries whose collection has no song list.
        return { ...current, ...p, ...lists, trash: pruneTrash(p.trash), unsaved: pruneUnsaved(p.unsaved ?? []) };
      },
      onRehydrateStorage: () => (state) => { if (state) rebuildIndexes(state); },
    },
  ),
);
