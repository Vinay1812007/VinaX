import { useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import type { Song } from '@/types';
import type { HeroCard } from '@/components/ui/scroll-morph-hero';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { cn } from '@/utils/cn';
import { initialOf } from '@/features/stats/artwork';
import type { RecapArtist } from './recap';
import { Enter } from './Enter';

/**
 * The pictures of the recap's screens. What arrives, arrives once (Enter);
 * what keeps moving after that reads the screen's clock (`playhead`, 0 → 1),
 * so Pause, a held finger and reduced motion stop it with everything else.
 * All of them are decoration, except DayClock, which names its numbers.
 */

export function Cover({ song, size }: { song: Song; size: 'sm' | 'lg' }) {
  const src = bestImage(song.images, size === 'lg' ? 500 : 150);
  return src && src !== FALLBACK_ART ? (
    <img className={cn('vxr-cover', size === 'lg' && 'is-lg')} src={src} alt="" />
  ) : (
    <span className={cn('vxr-cover is-blank', size === 'lg' && 'is-lg')} aria-hidden>{initialOf(song.title)}</span>
  );
}

export function Avatar({ artist, lg }: { artist: RecapArtist; lg?: boolean }) {
  return artist.image ? (
    <img className={cn('vxr-avatar', lg && 'is-lg')} src={artist.image} alt="" />
  ) : (
    <span className={cn('vxr-avatar is-blank', lg && 'is-lg')} aria-hidden>{initialOf(artist.name)}</span>
  );
}

function Tile({ card }: { card: HeroCard }) {
  return card.src ? <img className="vxr-tile" src={card.src} alt="" /> : <span className="vxr-tile is-blank">{card.initial}</span>;
}

/** Rows of covers, sliding past each other. The phone layout shows the first two. */
const WALL_ROWS = 4;
const WALL_TILES = 9;
const WALL_DRIFT = 140;

function WallRow({ cards, row, playhead }: { cards: readonly HeroCard[]; row: number; playhead: MotionValue<number> }) {
  const left = row % 2 === 0;
  const x = useTransform(playhead, [0, 1], left ? [0, -WALL_DRIFT] : [-WALL_DRIFT, 0]);
  return (
    <Enter move={left ? 'fly' : 'flyBack'} slot={row + 2}>
      <m.div className="vxr-wall-row" style={{ x }}>
        {Array.from({ length: WALL_TILES }, (_, i) => <Tile key={i} card={cards[(row * 5 + i) % cards.length]} />)}
      </m.div>
    </Enter>
  );
}

export function CoverWall({ cards, playhead }: { cards: readonly HeroCard[]; playhead: MotionValue<number> }) {
  if (!cards.length) return null;
  return (
    <div className="vxr-wall" aria-hidden>
      {Array.from({ length: WALL_ROWS }, (_, r) => <WallRow key={r} cards={cards} row={r} playhead={playhead} />)}
    </div>
  );
}

/** The year's first song as a record: the disc slides out of its sleeve and turns. */
export function SleeveRecord({ song, playhead }: { song: Song; playhead: MotionValue<number> }) {
  const rotate = useTransform(playhead, [0, 1], [0, 540]);
  return (
    <Enter className="vxr-record" move="pop" slot={2} aria-hidden>
      <Enter className="vxr-disc-slot" move="slideOut" slot={5}>
        <m.div className="vxr-disc" style={{ rotate }}><Cover song={song} size="sm" /></m.div>
      </Enter>
      <Cover song={song} size="lg" />
    </Enter>
  );
}

/** Sound rings behind the year's first artist. */
export function ArtistRings({ artist }: { artist: RecapArtist }) {
  return (
    <div className="vxr-rings">
      {[3, 2, 1].map((n) => <Enter key={n} as="span" move="pop" slot={n + 3} className={`vxr-ring is-${n}`} aria-hidden />)}
      <Enter move="pop" slot={2}><Avatar artist={artist} lg /></Enter>
    </div>
  );
}

const hourLabel = (h: number): string => new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

/** The day as a clock of 24 hours: a longer ray, more plays. Midnight is at the top. */
export function DayClock({ hours, from, to }: { hours: readonly number[]; from: number; to: number }) {
  const max = Math.max(1, ...hours);
  const peak = hours.indexOf(Math.max(...hours));
  return (
    <div className="vxr-clock" role="img" aria-label={`Plays by hour: ${hours.map((n, h) => (n ? `${hourLabel(h)} ${n}` : '')).filter(Boolean).join(', ')}`}>
      {hours.map((n, h) => (
        <span key={h} className={cn('vxr-hour', h >= from && h < to && 'is-top')} style={{ transform: `rotate(${h * 15}deg)` }}>
          <Enter as="span" move="growY" slot={2 + h * 0.25} className="vxr-hour-ray" style={{ height: `${8 + (n / max) * 18}%` }} />
        </span>
      ))}
      <Enter className="vxr-clock-mid" move="pop" slot={4}>
        <span className="vxr-clock-peak">{hourLabel(peak)}</span>
        <span className="vxr-clock-note">your top hour</span>
      </Enter>
    </div>
  );
}

/** Where the covers land round the listener type: an arc above the words and one below. */
const BURST = [-152, -121, -90, -59, -28, 28, 59, 90, 121, 152].map((deg, i) => ({
  x: `${(Math.cos((deg * Math.PI) / 180) * 43).toFixed(1)}%`,
  y: `${(Math.sin((deg * Math.PI) / 180) * 35).toFixed(1)}%`,
  slot: 3 + (i % 5) * 0.5,
  tilt: ((i * 37) % 30) - 15,
}));

function BurstCover({ card, spot, playhead }: { card: HeroCard; spot: (typeof BURST)[number]; playhead: MotionValue<number> }) {
  const rotate = useTransform(playhead, [0, 1], [spot.tilt, -spot.tilt]);
  return (
    <Enter className="vxr-burst-spot" move="burst" slot={spot}>
      <m.div style={{ rotate }}><Tile card={card} /></m.div>
    </Enter>
  );
}

export function CoverBurst({ cards, playhead }: { cards: readonly HeroCard[]; playhead: MotionValue<number> }) {
  if (!cards.length) return null;
  return (
    <div className="vxr-burst" aria-hidden>
      {BURST.map((spot, i) => <BurstCover key={i} card={cards[i % cards.length]} spot={spot} playhead={playhead} />)}
    </div>
  );
}

/** 1.35.9 — the song of the year on a turning starburst, as Wrapped draws its number ones. */
export function StarCover({ song, playhead }: { song: Song; playhead: MotionValue<number> }) {
  const rotate = useTransform(playhead, [0, 1], [0, 120]);
  return (
    <div className="vxr-star-wrap" aria-hidden>
      <Enter className="vxr-star-slot" move="pop" slot={1}>
        <m.span className="vxr-star" style={{ rotate }} />
      </Enter>
      <Enter className="vxr-star-cover" move="pop" slot={2}><Cover song={song} size="lg" /></Enter>
    </div>
  );
}

/**
 * 1.35.9 — the bold shapes behind each screen (Wrapped's look): a big disc, a
 * ring and a band of stripes in the screen's second colour. Each screen sets
 * them out its own way (recap.css, [data-shapes]); they drift on the screen's
 * clock, so Pause and reduced motion stop them with everything else.
 */
export function Shapes({ variant, playhead }: { variant: number; playhead: MotionValue<number> }) {
  const drift = useTransform(playhead, [0, 1], [0, 1]);
  const a = useTransform(drift, (v) => `translate3d(${(v * 24).toFixed(1)}px, ${(v * -18).toFixed(1)}px, 0) rotate(${(v * 40).toFixed(1)}deg)`);
  const b = useTransform(drift, (v) => `translate3d(${(v * -30).toFixed(1)}px, ${(v * 22).toFixed(1)}px, 0) rotate(${(v * -30).toFixed(1)}deg)`);
  return (
    <div className="vxr-shapes" data-shapes={variant % 4} aria-hidden>
      <m.span className="vxr-shape is-disc" style={{ transform: a }} />
      <m.span className="vxr-shape is-ring" style={{ transform: b }} />
      <m.span className="vxr-shape is-stripes" style={{ transform: a }} />
    </div>
  );
}
