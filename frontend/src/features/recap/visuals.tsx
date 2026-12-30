import { useEffect, useMemo, type CSSProperties } from 'react';
import { useMotionValue, useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import type { Song } from '@/types';
import { RACE_MS } from '@/motion/story';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { cn } from '@/utils/cn';
import { initialOf } from '@/features/stats/artwork';
import { coverOf, type CoverCard } from './covers';
import { Enter } from './Enter';
import { REST } from './levels';
import { isMark, LETTER_BASE, LETTER_H, letterWidth, poseOf } from './poster';
import { raceOf, raceAt } from './race';
import type { RecapAlbum, RecapArtist, RecapDecade } from './recap';
import { useLevel, useStage } from './stage';

/**
 * The recap's pictures. One idea runs through them all: the screen is a set
 * of columns, and the columns stand on the music. Letters stretch with it,
 * pictures are cut into strips that ride it, and the charts are columns too.
 * What arrives, arrives once (Enter); what moves after that reads the stage
 * (stage.ts), so Pause, a held finger and reduced motion stop all of it.
 */

export function Cover({ song, px = 150, className }: { song: Song; px?: number; className?: string }) {
  const src = coverOf(song, px);
  return src ? <img className={cn('vxr-cover', className)} src={src} alt="" /> : <span className={cn('vxr-cover is-blank', className)} aria-hidden>{initialOf(song.title)}</span>;
}

export function Avatar({ artist, className }: { artist: RecapArtist; className?: string }) {
  return artist.image ? <img className={cn('vxr-avatar', className)} src={artist.image} alt="" /> : <span className={cn('vxr-avatar is-blank', className)} aria-hidden>{initialOf(artist.name)}</span>;
}

function Letter({ ch, i, slot }: { ch: string; i: number; slot: number }) {
  const level = useLevel(i);
  const mark = isMark(ch);
  const pose = poseOf(i);
  const scaleY = useTransform(level, (v) => (mark ? 1 : pose + (1 - pose) * v));
  const w = letterWidth(ch);
  return (
    <span className={cn('vxr-letter', i % 2 === 1 && !mark && 'hangs')} style={{ flexGrow: w }}>
      <Enter as="span" move="growY" slot={slot}>
        <m.span style={{ scaleY }}>
          <svg viewBox={`0 0 ${w} ${LETTER_H}`} preserveAspectRatio="none" focusable="false">
            <text x="0" y={LETTER_BASE} textLength={w} lengthAdjust="spacingAndGlyphs">{ch}</text>
          </svg>
        </m.span>
      </Enter>
    </span>
  );
}

/** A word or a number set as tall letters that rise and fall with the music. Its box is given by CSS; the words are for the eye only, so say them in text too. */
export function Letters({ text, slot = 0, className }: { text: string; slot?: number; className?: string }) {
  return (
    <span className={cn('vxr-letters', className)} aria-hidden>
      {[...text].map((ch, i) => <Letter key={i} ch={ch} i={i} slot={slot + i * 0.5} />)}
    </span>
  );
}

const STRIPS = 6;
/** How far a strip rides, as a share of the picture's height. */
const RIDE = 16;

function Strip({ src, i }: { src: string | null; i: number }) {
  const level = useLevel(i + 1);
  const y = useTransform(level, (v) => `${((v - REST) * (i % 2 ? RIDE : -RIDE)).toFixed(2)}%`);
  return (
    <Enter className="vxr-strip" move={i % 2 ? 'climb' : 'fall'} slot={1 + i * 0.4}>
      <m.span className={cn('vxr-strip-in', !src && 'is-blank')} style={{ y }}>
        {src && <img src={src} alt="" style={{ width: `${STRIPS * 100}%`, left: `${-i * 100}%` }} />}
      </m.span>
    </Enter>
  );
}

/** A picture cut into strips. `initial` stands in when there is no picture. */
export function Strips({ src, initial, className }: { src: string | null; initial: string; className?: string }) {
  return (
    <div className={cn('vxr-strips', className)} aria-hidden>
      {Array.from({ length: STRIPS }, (_, i) => <Strip key={i} src={src} i={i} />)}
      {!src && <span className="vxr-strips-initial">{initial}</span>}
    </div>
  );
}

const WIPE_COLUMNS = 6;

/** The last screen's colour, drawn back in columns. */
export function Wipe({ palette }: { palette: string }) {
  if (useReducedMotionPref()) return null;
  return (
    <div className="vxr-wipe" data-palette={palette} aria-hidden>
      {Array.from({ length: WIPE_COLUMNS }, (_, i) => <Enter key={i} as="span" move="wipe" slot={(i * 5) % WIPE_COLUMNS} />)}
    </div>
  );
}

const COLUMNS = 5;
const COLUMN_TILES = 6;
/** How far a column of covers travels over the screen's time, as a share of its own height. */
const DRIFT = 22;

function CoverColumn({ cards, i }: { cards: readonly CoverCard[]; i: number }) {
  const { playhead } = useStage();
  const y = useTransform(playhead, [0, 1], i % 2 ? [`-${DRIFT}%`, '0%'] : ['0%', `-${DRIFT}%`]);
  return (
    <Enter move={i % 2 ? 'climb' : 'fall'} slot={i + 1}>
      <m.div className="vxr-column" style={{ y }}>
        {Array.from({ length: COLUMN_TILES }, (_, t) => {
          const c = cards[(i * 7 + t) % cards.length];
          return c.src ? <img key={t} className="vxr-tile" src={c.src} alt="" /> : <span key={t} className="vxr-tile is-blank">{c.initial}</span>;
        })}
      </m.div>
    </Enter>
  );
}

/** The year's covers in columns that slide past each other. */
export function CoverColumns({ cards }: { cards: readonly CoverCard[] }) {
  if (!cards.length) return null;
  return <div className="vxr-columns" aria-hidden>{Array.from({ length: COLUMNS }, (_, i) => <CoverColumn key={i} cards={cards} i={i} />)}</div>;
}

/** 0 → 1 once, from when the screen opens; at 1 straight away with reduced motion. */
function useRun(ms: number): MotionValue<number> {
  const reduced = useReducedMotionPref();
  const run = useMotionValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      run.set(1);
      return;
    }
    let raf = 0;
    let done = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      done += Math.min(100, now - prev);
      prev = now;
      run.set(Math.min(1, done / ms));
      if (done < ms) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduced, ms, run]);
  return run;
}

type RaceData = NonNullable<ReturnType<typeof raceOf>>;

function Runner({ artist, race, i, run }: { artist: RecapArtist; race: RaceData; i: number; run: MotionValue<number> }) {
  const y = useTransform(run, (t) => `${(raceAt(race, t).places[i] * 100).toFixed(1)}%`);
  const x = useTransform(run, (t) => `calc((100% - var(--lane)) * ${(raceAt(race, t).plays[i] / race.most - 1).toFixed(4)})`);
  const plays = useTransform(run, (t) => Math.round(raceAt(race, t).plays[i]).toLocaleString());
  return (
    <m.li className="vxr-runner" style={{ y, height: `${100 / race.count}%` }}>
      <Enter as="p" className="vxr-runner-name" move="fly" slot={i + 1}><span>{artist.name}</span><m.span className="vxr-runner-plays" aria-hidden>{plays}</m.span><span className="sr-only">, {artist.plays} plays</span></Enter>
      <div className="vxr-runner-lane">
        <m.span className={`vxr-runner-bar vxr-tone-${i + 1}`} style={{ x }}><Avatar artist={artist} /></m.span>
      </div>
    </m.li>
  );
}

/** The top artists month by month: whoever has more plays by then is ahead. */
export function Race({ artists, year }: { artists: readonly RecapArtist[]; year: number }) {
  const race = useMemo(() => raceOf(artists), [artists]);
  const run = useRun(RACE_MS);
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => new Date(year, i, 1).toLocaleDateString(undefined, { month: 'long' })), [year]);
  const month = useTransform(run, (t) => (race ? months[raceAt(race, t).month] : ''));
  if (!race) return null;
  return (
    <div className="vxr-race">
      <p className="vxr-race-month" aria-hidden><m.span>{month}</m.span></p>
      <ol className="vxr-race-lanes">{artists.map((a, i) => <Runner key={a.name} artist={a} race={race} i={i} run={run} />)}</ol>
    </div>
  );
}

/** A column's height as a share of the room its chart leaves for columns (recap.css › --room). */
const share = (of: number) => ({ '--share': of.toFixed(3) }) as CSSProperties;

/** The top albums, each cover on a column as tall as its plays. */
export function AlbumColumns({ albums }: { albums: readonly RecapAlbum[] }) {
  return (
    <div className="vxr-stacks" aria-hidden>
      {albums.map((al, i) => (
        <Enter key={`${al.id}-${al.name}`} className="vxr-stack" move="climb" slot={albums.length - i}>
          <Cover song={al.song} px={i ? 150 : 250} />
          <span className={`vxr-stack-bar vxr-tone-${i + 1}`} style={share(al.plays / albums[0].plays)}>{i + 1}</span>
        </Enter>
      ))}
    </div>
  );
}

export const decadeName = (from: number): string => (from >= 2000 ? `${from}s` : `${from % 100}s`);

export function DecadeColumns({ decades }: { decades: readonly RecapDecade[] }) {
  const max = Math.max(...decades.map((d) => d.pct), 1);
  return (
    <div className="vxr-bars" role="img" aria-label={`Plays by release decade: ${decades.map((d) => `${decadeName(d.from)} ${d.pct}%`).join(', ')}`}>
      {decades.map((d, i) => (
        <span key={d.from} className={cn('vxr-bar', d.pct === max && 'is-top')}>
          <Enter as="span" className="vxr-bar-value" slot={i * 0.5 + 4}>{d.pct}%</Enter>
          <Enter as="span" className="vxr-bar-fill" move="growY" slot={i * 0.5 + 2} style={share(Math.max(0.02, d.pct / max))} />
          <span className="vxr-bar-label">{decadeName(d.from)}</span>
        </span>
      ))}
    </div>
  );
}

/** Plays per month; the busiest carries the cover of its song. */
export function MonthColumns({ months, top, song, year }: { months: readonly number[]; top: number; song: Song | null; year: number }) {
  const max = Math.max(1, ...months);
  const name = (i: number, month: 'long' | 'narrow') => new Date(year, i, 1).toLocaleDateString(undefined, { month });
  return (
    <div className="vxr-bars is-months" role="img" aria-label={`Plays per month: ${months.map((n, i) => `${name(i, 'long')} ${n}`).join(', ')}`}>
      {months.map((n, i) => (
        <span key={i} className={cn('vxr-bar', i === top && 'is-top')}>
          {i === top && song && <Enter as="span" className="vxr-bar-cover" move="pop" slot={9}><Cover song={song} /></Enter>}
          {/* The busiest month comes up last. */}
          <Enter as="span" className="vxr-bar-fill" move="growY" slot={i === top ? 8 : 2 + i * 0.4} style={share(Math.max(0.02, n / max))} />
          <span className="vxr-bar-label">{name(i, 'narrow')}</span>
        </span>
      ))}
    </div>
  );
}

const hourLabel = (h: number): string => new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

/** The day as a clock of 24 hours: a longer ray, more plays. Midnight is at the top. */
export function DayClock({ hours, from, to }: { hours: readonly number[]; from: number; to: number }) {
  const max = Math.max(1, ...hours);
  const peak = hours.indexOf(max);
  return (
    <div className="vxr-clock" role="img" aria-label={`Plays by hour: ${hours.map((n, h) => (n ? `${hourLabel(h)} ${n}` : '')).filter(Boolean).join(', ')}`}>
      {hours.map((n, h) => (
        <span key={h} className={cn('vxr-hour', h >= from && h < to && 'is-top')} style={{ transform: `rotate(${h * 15}deg)` }}>
          <Enter as="span" move="growY" slot={2 + h * 0.25} className="vxr-hour-ray" style={{ height: `${5 + (n / max) * 24}%` }} />
        </span>
      ))}
      <Enter className="vxr-clock-mid" move="pop" slot={4}>
        <span className="vxr-clock-peak">{hourLabel(peak)}</span>
        <span className="vxr-clock-note">your top hour</span>
      </Enter>
    </div>
  );
}
