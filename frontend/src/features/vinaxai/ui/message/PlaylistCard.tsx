/**
 * VinaX AI replies — a playlist VinaX AI wrote (a `vinax-playlist` block,
 * engine/playlistBlock.ts) as a card: Play, Add to queue, Save to library.
 * The songs are looked up in the catalogue only when a button is pressed
 * (engine/suggest.ts, one resolver for every card, so a second press never
 * searches again). Play starts on the first song found and adds the rest in
 * order as they are found. Model output is only ever shown as text and used
 * as search words.
 */
import { useReducer, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlayIcon, PlusIcon, QueueIcon, SongIcon } from '@/components/Icons';
import { tr, useT } from '@/i18n';
import { toast } from '@/store/toastStore';
import type { Song } from '@/types';
import { parsePlaylistBlock } from '../../engine/playlistBlock';
import type { Lookup, SongResolver } from '../../engine/suggest';

const PREVIEW_ROWS = 4;
// The catalogue search, the player, the library and the sign-in gate load on
// the first press: imported here directly they would pull app modules out of
// the first-load chunk into shared chunks (README.md › bundle).
let resolver: SongResolver | null = null;
const getResolver = async (): Promise<SongResolver> => (resolver ??= (await import('../../engine/suggest')).createSongResolver());
const playerStore = async () => (await import('@/store/playerStore')).usePlayerStore;
/** Bumped by every Play press on any card: an older press stops adding songs. */
let playRun = 0;

export const uniqueSongs = (found: readonly Lookup[]): Song[] => {
  const seen = new Set<string>();
  return found.filter((s): s is Song => !!s && !seen.has(s.id) && !!seen.add(s.id));
};

function missingToast(found: readonly Lookup[]): void {
  const missing = found.filter((s) => s === null).length;
  if (missing === 1) toast(tr('1 song isn’t in the catalogue'));
  else if (missing > 1) toast(tr('{n} songs aren’t in the catalogue', { n: missing }));
}
const nothingFound = (found: readonly Lookup[]): void => {
  toast(found.some((s) => s === null) ? tr('None of these songs are in the catalogue right now') : tr('Couldn’t reach the catalogue. Try again.'));
};

type Busy = 'play' | 'save' | 'queue';

export function PlaylistCard({ text }: { text: string }): ReactNode {
  const t = useT();
  const draft = parsePlaylistBlock(text);
  const navigate = useNavigate();
  const [busy, setBusy] = useState<Busy | null>(null);
  const [open, setOpen] = useState(false);
  const [, rowsChanged] = useReducer((n: number) => n + 1, 0);
  if (!draft.songs.length) return null;
  const refs = draft.songs;
  const title = draft.title === 'Playlist from VinaX AI' ? t('Playlist from VinaX AI') : draft.title;
  const from = { kind: 'playlist', label: title } as const;

  const play = async (): Promise<void> => {
    const r = await getResolver();
    const usePlayerStore = await playerStore();
    const { orderedFeed } = await import('../../engine/suggest');
    const player = () => usePlayerStore.getState();
    const run = ++playRun;
    const known = refs.map((ref) => r.peek(ref));
    if (known.every((s) => s !== undefined)) {
      const songs = uniqueSongs(known);
      if (!songs.length) return nothingFound(known);
      player().playQueue(songs, 0, { from, all: true });
      missingToast(known);
      return;
    }
    let firstId: string | null = null;
    let stopped = false;
    let started!: () => void;
    const playing = new Promise<void>((res) => (started = res));
    const feed = orderedFeed(refs.length, (songs) => {
      if (stopped) return;
      const stillOurs = firstId !== null && player().queue.some((s) => s.id === firstId);
      if (run !== playRun || (firstId !== null && !stillOurs)) { stopped = true; return; }
      if (firstId === null) {
        const [head, ...rest] = songs;
        player().playQueue([head], 0, { from });
        started();
        const p = player();
        if (p.queue[p.index]?.id !== head.id) { stopped = true; return; }
        firstId = head.id;
        if (rest.length) player().extendList(rest);
        return;
      }
      player().extendList(songs);
    });
    const all = r.resolve(refs, (i, song) => { feed(i, song); rowsChanged(); })
      .then((found) => {
        if (run !== playRun) return;
        if (firstId === null && !stopped) nothingFound(found);
        else if (firstId !== null) missingToast(found);
      })
      .catch(() => undefined);
    await Promise.race([playing, all]);
  };

  const resolveAll = async (): Promise<Lookup[]> => (await getResolver()).resolve(refs, rowsChanged);
  const save = async (): Promise<void> => {
    const found = await resolveAll();
    const songs = uniqueSongs(found);
    if (!songs.length) return nothingFound(found);
    const lib = (await import('@/store/libraryStore')).useLibraryStore.getState();
    const id = lib.createCollection(title);
    const added = lib.addManyToCollection(id, songs);
    if (added > 0) toast(tr('Saved “{title}” with {n} songs', { title, n: added }), { action: { label: tr('Open'), onClick: () => navigate(`/collection/${id}`) } });
    missingToast(found);
  };
  const queue = async (): Promise<void> => {
    const found = await resolveAll();
    const songs = uniqueSongs(found);
    if (!songs.length) return nothingFound(found);
    (await playerStore()).getState().enqueueAll(songs);
    missingToast(found);
  };

  const press = async (kind: Busy): Promise<void> => {
    if (busy) return;
    setBusy(kind);
    try {
      // A signed-out visitor signs in first, then the press goes on.
      if (kind !== 'save') {
        const { requireAccount } = await import('@/services/auth/gate');
        if (!requireAccount('listen', () => void press(kind))) return;
      }
      await (kind === 'play' ? play() : kind === 'save' ? save() : queue());
    } catch {
      toast(tr('Couldn’t reach the catalogue. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const rows = open ? refs : refs.slice(0, PREVIEW_ROWS);
  return (
    <section className="axm-playlist" aria-label={t('Playlist: {title}', { title })}>
      <div className="axm-playlist-head">
        <span className="axm-playlist-art" aria-hidden="true"><SongIcon className="ax-ico" /></span>
        <span className="axm-playlist-name">
          <strong>{title}</strong>
          <span className="axm-meta">{t('{n} songs', { n: refs.length })}</span>
        </span>
      </div>
      <div className="axm-playlist-actions">
        <button type="button" className="ax-chip is-primary" onClick={() => void press('play')} disabled={busy !== null}>
          <PlayIcon className="ax-ico-xs" />{busy === 'play' ? t('Finding songs…') : t('Play')}
        </button>
        <button type="button" className="ax-chip" onClick={() => void press('queue')} disabled={busy !== null}>
          <QueueIcon className="ax-ico-xs" />{busy === 'queue' ? t('Adding…') : t('Add to queue')}
        </button>
        <button type="button" className="ax-chip" onClick={() => void press('save')} disabled={busy !== null}>
          <PlusIcon className="ax-ico-xs" />{busy === 'save' ? t('Saving…') : t('Save to library')}
        </button>
      </div>
      <ol className="axm-playlist-list">
        {rows.map((s, i) => {
          const missing = resolver?.peek(s) === null;
          return (
            <li key={`${i}-${s.title}`} className={missing ? 'is-missing' : undefined}>
              <span className="axm-playlist-n" aria-hidden="true">{i + 1}</span>
              <span className="axm-playlist-title">{s.title}</span>
              <span className="axm-playlist-artist">{missing ? t('Not in the catalogue') : s.artist}</span>
            </li>
          );
        })}
      </ol>
      {refs.length > PREVIEW_ROWS && (
        <button type="button" className="axm-link-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t('Show fewer') : t('Show all {n} songs', { n: refs.length })}
        </button>
      )}
    </section>
  );
}
