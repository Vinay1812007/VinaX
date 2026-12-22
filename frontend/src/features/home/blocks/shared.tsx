import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Shelf } from '@/components/Shelf';
import { MediaCard } from '@/components/MediaCard';
import { usePlayerStore } from '@/store/playerStore';
import { useHistoryStore } from '@/store/historyStore';
import { getSessionIntent } from '@/services/personalization/sessionIntent';
import { servedKeySet } from '@/services/recommendation/songIdentity';
import { recordExposure } from '@/services/recommendation/exposure';
import { NO_SIGNALS, surfaceOrder, surfaceSignals, type SurfaceKind, type SurfaceSignals } from '@/services/recommendation/surfacePolicy';
import { songPath } from '@/utils/slug';
import { bestImage } from '@/utils/images';
import { useShelfSafety } from '../useShelfSafety';
import { homeIsStrict } from '../homeRefresh';
import type { Song } from '@/types';

/**
 * 9.0.0 — the pieces every Home block is built from.
 *
 * A Home list goes through one lens before it is shown: the listener's
 * CURRENT safety settings (live — a new hide, mute, Kid mode or "Less like
 * this" removes a song at once, cached lists included), then the surface's
 * repetition rule (services/recommendation/surfacePolicy.ts), read once per
 * Home visit so nothing reorders while the listener scrolls. Cross-shelf
 * de-duplication (../shelfLedger.ts) runs after the lens, in display order.
 */
const HomeSignals = createContext<SurfaceSignals>(NO_SIGNALS);

/**
 * Read the repetition signals once per Home generation: when Home opens, and
 * again after an explicit refresh — never while the listener scrolls. (The
 * blocks are not remounted for a new generation: their queries move to the
 * new keys and keep the previous shelves on screen until the new ones land.)
 */
export function HomeSignalsProvider({ generation, children }: { generation: number; children: ReactNode }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read the stores once per generation, on purpose
  const signals = useMemo(() => surfaceSignals(useHistoryStore.getState().entries, getSessionIntent().skippedSongIds, servedKeySet(), homeIsStrict()), [generation]);
  return <HomeSignals.Provider value={signals}>{children}</HomeSignals.Provider>;
}

export type ShelfLens = (songs: readonly Song[] | undefined, surface: SurfaceKind) => Song[];

/** Safety (live), then the surface rule (frozen for the visit). */
export function useShelfLens(): ShelfLens {
  const allowed = useShelfSafety();
  const signals = useContext(HomeSignals);
  return useCallback((songs, surface) => surfaceOrder((songs ?? []).filter(allowed), surface, signals), [allowed, signals]);
}

/**
 * Mounts a home block only when it scrolls within ~800px of the viewport
 * (4.18.3 TBT pass). Until then it holds a fixed-height placeholder so the
 * page keeps scroll depth (without one, every collapsed block would sit
 * inside the observer margin at once and everything would mount together).
 * The swap happens ~a screen before the block is visible, so listeners never
 * see the placeholder and CLS stays 0. Falls back to mounting immediately
 * when IntersectionObserver is unavailable. A block that is not mounted does
 * not fetch.
 */
/** The placeholder's height (Tailwind h-56), held by a mounted block until it shows something. */
const HELD = { minHeight: '14rem' } as const;

export function DeferredBlock({ render }: { render?: () => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (on) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setOn(true);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setOn(true);
    }, { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [on]);
  // QA 2026-12-21 — a block mounts before its data: most render nothing while
  // they load, so the placeholder's space vanished, then came back as a shelf,
  // and every shelf under it jumped twice (Home CLS 0.21 on a tablet). A block
  // that mounts on screen as the page opens keeps the placeholder's height
  // until it shows something (or 6 s pass: one with nothing to show then folds
  // away, once).
  const [held, setHeld] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const born = useRef(typeof performance === 'undefined' ? 0 : performance.now());
  useEffect(() => {
    if (!on || !held) return;
    const el = box.current;
    if (!el) return;
    const shows = (): boolean => [...el.children].some((c) => c.getBoundingClientRect().height > 0);
    // Only a block on screen needs its space held: one still below the fold
    // moves nothing the listener sees, and holding it would let the page's end
    // shrink under a thumb that reached the bottom.
    const belowFold = el.getBoundingClientRect().top >= window.innerHeight;
    // Only while the page opens: a block reached by scrolling mounts ahead of
    // the thumb, and one that ends up empty must not fold away under it.
    const late = typeof performance === 'undefined' || performance.now() - born.current > 2_500;
    if (late || belowFold || shows() || typeof MutationObserver === 'undefined') {
      setHeld(false);
      return;
    }
    const mo = new MutationObserver(() => {
      if (shows()) setHeld(false);
    });
    mo.observe(el, { childList: true, subtree: true });
    const t = window.setTimeout(() => setHeld(false), 6_000);
    return () => {
      mo.disconnect();
      window.clearTimeout(t);
    };
  }, [on, held]);
  if (on) {
    return (
      <div ref={box} className={held ? undefined : 'contents'} style={held ? HELD : undefined} aria-busy={held || undefined}>
        {render?.()}
      </div>
    );
  }
  return <div ref={ref} className="h-56" aria-hidden />;
}

/**
 * 9.1.0 — a shelf records the songs it PUT ON SCREEN in the shared exposure
 * ledger, so the next Home generation (and the queue and the Daily mix) know
 * they have been seen.
 *
 * Why here, and not where the songs are fetched: a fetched-but-never-rendered
 * list is not an impression. Home's blocks are visibility-mounted, so a shelf
 * the listener never scrolled to never mounts, never renders and therefore
 * never records — which is the behaviour we want. The write happens in an
 * effect (never during render), once per set of songs.
 *
 * It does not reorder anything the listener is looking at: Home reads the
 * ledger once per generation (HomeSignalsProvider above), so what is recorded
 * now takes effect at the next Home visit or refresh.
 */
function useRecordShown(songs: readonly Song[]): void {
  const fingerprint = songs.map((s) => s.id).join(',');
  useEffect(() => {
    if (!songs.length) return;
    recordExposure(songs, 'shown');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one write per distinct list of songs
  }, [fingerprint]);
}

/** A shelf of songs: tap a card to open the song, its play button plays the shelf from that song. */
export function SongShelf({ title, explanation, songs, seeAllTo, action }: { title: string; explanation?: string; songs: Song[]; seeAllTo?: string; action?: ReactNode }) {
  const playQueue = usePlayerStore((s) => s.playQueue);
  useRecordShown(songs);
  if (!songs.length) return null;
  return (
    <Shelf title={title} explanation={explanation} seeAllTo={seeAllTo} action={action} layout={songs.length <= 8 ? 'grid' : 'rail'}>
      {songs.map((song, i) => (
        <MediaCard
          key={song.id}
          to={songPath(song)}
          image={bestImage(song.images)}
          images={song.images}
          title={song.title}
          subtitle={song.subtitle}
          song={song}
          onPlay={() => playQueue(songs, i)}
        />
      ))}
    </Shelf>
  );
}


/**
 * More shelves of a block. 1.35.7 — shown as they are, without the old
 * "More trending" / "More from your listening" fold the listener had to open:
 * they still mount (and fetch) only when they scroll near (DeferredBlock).
 * `id`, `label` and `hint` are kept for the shelf ledger and callers.
 */
export function MoreShelves({ children }: { id: string; label: string; hint?: string; children: () => ReactNode }) {
  return <DeferredBlock render={children} />;
}
