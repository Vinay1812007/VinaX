import { useContext, useMemo, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import * as m from 'motion/react-m';
import { Link } from 'react-router-dom';
import { cn } from '@/utils/cn';
import { artSrcSet, bestImage, derivedVariants, FALLBACK_ART } from '@/utils/images';
import { rememberCtxSong } from '@/utils/ctxSongs';
import { isFavoriteIn } from '@/utils/favIndex';
import type { ImageVariant, Song } from '@/types';
import { HeartIcon, PlayIcon } from './Icons';
import { toggleLike } from './FavButton';
import { useLibraryStore } from '@/store/libraryStore';
import { useReasonStore } from '@/store/reasonStore';
import { TileContext } from './bento';
import { preloadRoute } from '@/router/preload';
import { SHARED_ART_ID, markSharedArt } from '@/utils/sharedArt';
import { SPRING } from '@/motion/presets';
import '@/styles/pages/tracklist.css';

// Package A8 — dev-mode recommendation debugging: open the app with
// ?debug=recs and every song card grows a tiny line of its top scoring
// reasons. Read once at load; costs nothing when the flag is absent.
const RECS_DEBUG =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === 'recs';

// 4.18.0 LCP-discovery fix: on a cold load the first tiles painted sit above
// the fold and one of them is usually the LCP element — and they were ALL
// loading="lazy", which tells the browser to deprioritize the exact image
// Lighthouse is timing. The first few cards of a session get eager +
// fetchpriority=high from this small module budget; every card after them
// (and every later SPA route, budget already spent) stays lazy as before.
let eagerBudget = 6;

/** Initials and a hue for an artist with no photo (stable per name). */
function monogram(name: string): { initials: string; hue: number } {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() || '♪';
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return { initials, hue: h % 360 };
}

interface Props {
  to: string;
  image: string;
  /** Raw size variants — enables a responsive srcset so small cells fetch small files. */
  images?: ImageVariant[];
  title: string;
  subtitle?: string;
  round?: boolean;
  /** Fill the parent cell (grid layouts) instead of fixed shelf width. */
  fluid?: boolean;
  onPlay?: () => void;
  /** When provided, the card gains a hover ♥ that toggles Favorites. */
  song?: Song;
}

export function MediaCard({ to, image, images, title, subtitle, round, fluid, onPlay, song }: Props) {
  const isFav = useLibraryStore((s) => (song ? isFavoriteIn(s.favorites, song.id) : false));
  // A8 — unconditional hook call (rules of hooks); selects nothing unless debugging.
  const debugReason = useReasonStore((s) => (RECS_DEBUG && song ? s.reasons[song.id] : undefined));
  // Song cards feed the right-click context menu (idempotent map write).
  if (song) rememberCtxSong(song);
  // Claim an eager slot exactly once per card instance (ref survives
  // re-renders, so a favoriting re-render can't re-drain the budget).
  const eagerRef = useRef<boolean | null>(null);
  if (eagerRef.current === null) eagerRef.current = eagerBudget > 0 && (eagerBudget--, true);
  const eager = eagerRef.current;
  // URL rewriting per variant — only redo it when the variants change, not on
  // every favourite/hover re-render of a shelf full of cards.
  const dv = useMemo(() => (images ? derivedVariants(images) : undefined), [images]);
  // v2 — a person with no photo gets their initials, not the generic wave art.
  const firstSrc = (dv ? bestImage(dv, 250) : image) || FALLBACK_ART;
  const [noPhoto, setNoPhoto] = useState(false);
  const mono = round && (noPhoto || firstSrc === FALLBACK_ART) ? monogram(title) : null;
  // 2026-12-15 — in a bento shelf the card is a glass tile of the cell's size.
  const tile = useContext(TileContext);
  // Opening it: its cover becomes the detail page header's (shared layout,
  // utils/sharedArt.ts). The page is fetched on hover, focus or the first
  // touch so it can render in the same moment (router/preload.ts).
  const [morphing, setMorphing] = useState(false);
  const warm = () => preloadRoute(to);
  const onOpen = (e: MouseEvent<HTMLElement>) => {
    const link = (e.target as HTMLElement).closest('a');
    if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    markSharedArt(to);
    flushSync(() => setMorphing(true));
  };
  return (
    <article
      data-deter-context
      data-song-id={song?.id}
      onPointerEnter={warm}
      onFocus={warm}
      onPointerDown={warm}
      onClickCapture={onOpen}
      className={cn(
        'vx-media-card group',
        tile ? `is-tile is-${tile} w-full` : fluid ? 'w-full' : 'w-40 sm:w-44 shrink-0',
      )}
    >
      <m.div layoutId={morphing ? SHARED_ART_ID : undefined} transition={SPRING.smooth} className={cn('vx-media-art', round && 'is-artist')}>
        <Link to={to} tabIndex={-1} aria-hidden="true">
        {mono ? (
          <span className="vx-media-monogram" style={{ ['--mono-h' as string]: mono.hue }}>{mono.initials}</span>
        ) : (
        <img
          /* 4.19.5 image-quality pass: the 4.18.0 flat 150 cap kept PSI happy
             but read SOFT on 2x+ phones (owner report). The CDN also serves
             250/350 variants (derivedVariants rewrites them from the 500 URL,
             verified live) — so tiles now negotiate 50/150/250/350: 1x
             desktops take 150, retina phones take 350 (sharp at ≤200 CSS px),
             and nothing fetches the 46 KB 500 except detail-page heroes.
             Derived URLs are constructed, so onError first retries the
             catalog-published original before giving up to placeholder art. */
          src={firstSrc}
          onError={(e) => {
            const t = e.target as HTMLImageElement;
            t.srcset = ''; // srcset outranks src — must clear it for the fallback to show
            const original = images ? bestImage(images, 300) : '';
            if (original && t.src !== original && !t.dataset.vxRetried) {
              t.dataset.vxRetried = '1';
              t.src = original; // derived size missing on CDN — use the real 500
              return;
            }
            if (round) setNoPhoto(true);
            else t.src = FALLBACK_ART;
          }}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          fetchPriority={eager ? 'high' : undefined}
          decoding="async"
          width={160}
          height={160}
          srcSet={dv ? artSrcSet(dv, 350) : undefined}
          sizes={
            images
              ? fluid
                ? '(min-width: 1280px) 200px, (min-width: 640px) 22vw, 44vw'
                : '(min-width: 640px) 160px, 144px'
              : undefined
          }
          className={cn('w-full aspect-square object-cover', round ? 'rounded-full' : 'rounded-lg')}
        />
        )}
        </Link>
        {song && (
          <button
            aria-label={isFav ? `Remove ${title} from favorites` : `Add ${title} to favorites`}
            aria-pressed={isFav}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleLike(song);
            }}
            // 9.0.0 — a quiet 32px badge (44px to hit): a liked song shows an Iris heart, the rest appear on hover.
            className={cn('vx-card-fav', isFav ? 'is-on' : 'hover-reveal')}
          >
            <HeartIcon className="w-4 h-4" filled={isFav} />
          </button>
        )}
        {onPlay && (
          <>
            {/* Legibility scrim under the play chip — always on for touch, fades in on hover. */}
            <div aria-hidden className="card-scrim" />
            <button
              aria-label={`Play ${title}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onPlay();
              }}
              className="card-play"
            >
              <PlayIcon />
            </button>
          </>
        )}
      </m.div>
      {/* One line each (8.0): every card in a shelf ends on the same baseline. */}
      <p className={cn('vx-media-title', round && 'text-center')} title={title}><Link to={to}>{title}</Link></p>
      {subtitle && (
        <p className={cn('vx-media-subtitle truncate', round && 'text-center')}>
          {subtitle}
        </p>
      )}
      {debugReason && (
        <p className="mt-1 text-[10px] leading-tight text-tide-400/90 line-clamp-2" title={debugReason}>
          {debugReason}
        </p>
      )}
    </article>
  );
}
