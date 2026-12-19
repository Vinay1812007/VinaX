import type { ReactNode } from 'react';
import type { MotionValue } from 'motion/react';
import type { Song } from '@/types';
import type { HeroCard } from '@/components/ui/scroll-morph-hero';
import { CountUp } from '@/motion/primitives';
import { cn } from '@/utils/cn';
import { DAYPARTS, type YearRecap } from './recap';
import { Enter } from './Enter';
import { ArtistRings, Avatar, Cover, CoverBurst, CoverWall, DayClock, SleeveRecord, StarCover } from './visuals';

/**
 * The recap's screens, in up to three parts. The phone layout stacks them
 * (copy, visual, more); the computer layout puts copy and more on the left
 * and the visual on the right (styles/pages/recap.css). Every part arrives
 * on its own beat (Enter).
 *
 * 1.35.9 — Spotify Wrapped and YouTube Music Recap style: every screen is a
 * block of one bold colour (`palette`) with big shapes moving behind it, and
 * the year's top song and top albums have screens of their own.
 */
export type Palette = 'night' | 'lime' | 'pink' | 'blue' | 'orange' | 'violet';
export interface Slide {
  id: string;
  label: string;
  palette: Palette;
  copy?: ReactNode;
  visual?: ReactNode;
  more?: ReactNode;
  /** Covers the whole stage, under the words. */
  behind?: ReactNode;
}

const fmt = (n: number): string => n.toLocaleString();
export const plural = (n: number, one: string, many = `${one}s`): string => `${fmt(n)} ${n === 1 ? one : many}`;
const dateLong = (ts: number): string => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
const monthName = (year: number, m: number): string => new Date(year, m, 1).toLocaleDateString(undefined, { month: 'long' });
const monthShort = (year: number, m: number): string => new Date(year, m, 1).toLocaleDateString(undefined, { month: 'narrow' });
const artistLine = (s: Song): string => s.artists?.map((a) => a.name).filter(Boolean).join(', ') || s.subtitle || '';

function Head({ over, title, children }: { over: string; title: ReactNode; children?: ReactNode }) {
  return (
    <>
      <Enter as="p" className="vxr-over">{over}</Enter>
      <Enter as="h2" className="vxr-title" slot={1}>{title}</Enter>
      {children}
    </>
  );
}

/** Every screen between the opening and the summary (both drawn by RecapStory). */
export function buildSlides(r: YearRecap, covers: readonly HeroCard[], playhead: MotionValue<number>): Slide[] {
  const out: Slide[] = [];
  const year = r.year;

  out.push({
    id: 'minutes',
    label: 'Minutes listened',
    palette: 'lime',
    copy: (
      <>
        <Enter as="p" className="vxr-over">Time well spent</Enter>
        <Enter as="h2" className="vxr-big" slot={1}>
          {r.estimated && <span className="vxr-approx" aria-label="about">≈</span>}
          <CountUp value={r.minutes} duration={1800} />
        </Enter>
        <Enter as="p" className="vxr-big-unit" slot={2}>minutes of music</Enter>
        <Enter as="p" className="vxr-lede" slot={3}>
          {plural(r.plays, 'play')} across {plural(r.activeDays, 'day')}: {plural(r.uniqueSongs, 'different song')} from {plural(r.uniqueArtists, 'artist')}.
        </Enter>
        {r.estimated && <Enter as="p" className="vxr-note" slot={4}>≈ Some minutes are estimated from song lengths.</Enter>}
      </>
    ),
    visual: <CoverWall cards={covers} playhead={playhead} />,
  });

  if (r.firstSong) {
    const f = r.firstSong;
    out.push({
      id: 'first',
      label: `First song of ${year}`,
      palette: 'pink',
      copy: <Head over="Where it started" title={`Your first song of ${year}`} />,
      visual: <SleeveRecord song={f.song} playhead={playhead} />,
      more: (
        <div className="vxr-feature">
          <Enter as="p" className="vxr-feature-title" slot={6}>{f.song.title}</Enter>
          <Enter as="p" className="vxr-feature-sub" slot={7}>{artistLine(f.song)}</Enter>
          <Enter as="p" className="vxr-note" slot={8}>
            {dateLong(f.ts)}, {new Date(f.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
          </Enter>
        </div>
      ),
    });
  }

  if (r.topSongs.length) {
    const top = r.topSongs.slice(0, 5);
    out.push({
      id: 'songs',
      label: 'Your top songs',
      palette: 'blue',
      copy: (
        <Head over="On repeat" title="Your top songs">
          <Enter className="vxr-wide-only" move="pop" slot={top.length + 2} aria-hidden><Cover song={top[0].song} size="lg" /></Enter>
        </Head>
      ),
      // A countdown: the last of them first, number one at the end.
      visual: (
        <ol className="vxr-list">
          {top.map((t, i) => (
            <Enter as="li" key={t.song.id} className={cn('vxr-row', i === 0 && 'is-first')} move={i === 0 ? 'pop' : 'fly'} slot={i === 0 ? top.length + 2 : top.length - i + 1}>
              <span className="vxr-row-fill" aria-hidden><Enter as="span" move="growX" slot={top.length - i + 3} style={{ width: `${(t.plays / top[0].plays) * 100}%` }} /></span>
              <span className="vxr-rank">{i + 1}</span>
              <Cover song={t.song} size="sm" />
              <span className="vxr-row-text">
                <span className="vxr-row-title">{t.song.title}</span>
                <span className="vxr-row-sub">{artistLine(t.song)}</span>
              </span>
              <span className="vxr-row-count">{plural(t.plays, 'play')}</span>
            </Enter>
          ))}
        </ol>
      ),
    });
  }

  // Wrapped's "song of the year": number one on its own, with what it added up to.
  if (r.topSongs.length) {
    const t = r.topSongs[0];
    const mins = t.song.duration ? Math.round((t.song.duration * t.plays) / 60) : 0;
    out.push({
      id: 'topsong',
      label: `Your song of ${year}`,
      palette: 'orange',
      copy: (
        <Head over="Your number one" title={`Your song of ${year}`}>
          <Enter as="p" className="vxr-lede" slot={5}>
            You played it <strong>{plural(t.plays, 'time')}</strong>{mins > 1 ? `, about ${plural(mins, 'minute')} of it.` : '.'}
          </Enter>
        </Head>
      ),
      visual: (
        <div className="vxr-feature">
          <StarCover song={t.song} playhead={playhead} />
          <Enter as="p" className="vxr-feature-title" slot={3}>{t.song.title}</Enter>
          <Enter as="p" className="vxr-feature-sub" slot={4}>{artistLine(t.song)}</Enter>
        </div>
      ),
    });
  }

  if (r.topArtists.length) {
    const [lead, ...rest] = r.topArtists;
    out.push({
      id: 'artists',
      label: 'Your top artists',
      palette: 'violet',
      copy: <Head over="The voices of your year" title="Your top artists" />,
      visual: (
        <div className="vxr-feature">
          <ArtistRings artist={lead} />
          <Enter as="p" className="vxr-feature-title" slot={4}>{lead.name}</Enter>
          <Enter as="p" className="vxr-feature-sub" slot={5}>{plural(lead.plays, 'play')}</Enter>
        </div>
      ),
      more: rest.length > 0 && (
        <ol className="vxr-list" start={2}>
          {rest.map((a, i) => (
            <Enter as="li" key={a.name} className="vxr-row" move={i % 2 ? 'fly' : 'flyBack'} slot={i + 6}>
              <span className="vxr-rank">{i + 2}</span>
              <Avatar artist={a} />
              <span className="vxr-row-text"><span className="vxr-row-title">{a.name}</span></span>
              <span className="vxr-row-count">{plural(a.plays, 'play')}</span>
            </Enter>
          ))}
        </ol>
      ),
    });
  }

  // YouTube Music Recap's top albums: number one big, the rest under it.
  if (r.topAlbums.length >= 2) {
    const [lead, ...rest] = r.topAlbums;
    out.push({
      id: 'albums',
      label: 'Your top albums',
      palette: 'lime',
      copy: <Head over="Front to back" title="Your top albums" />,
      visual: (
        <div className="vxr-album-lead">
          <Enter move="pop" slot={2}><Cover song={lead.song} size="lg" /></Enter>
          <span className="vxr-album-text">
            <Enter as="span" className="vxr-album-rank" slot={3}>#1</Enter>
            <Enter as="p" className="vxr-feature-title" slot={3}>{lead.name}</Enter>
            <Enter as="p" className="vxr-feature-sub" slot={4}>{lead.by ? `${lead.by} · ` : ''}{plural(lead.plays, 'play')}</Enter>
          </span>
        </div>
      ),
      more: (
        <ol className="vxr-list" start={2}>
          {rest.map((al, i) => (
            <Enter as="li" key={`${al.id}-${al.name}`} className="vxr-row" move={i % 2 ? 'fly' : 'flyBack'} slot={i + 5}>
              <span className="vxr-rank">{i + 2}</span>
              <Cover song={al.song} size="sm" />
              <span className="vxr-row-text">
                <span className="vxr-row-title">{al.name}</span>
                {al.by && <span className="vxr-row-sub">{al.by}</span>}
              </span>
              <span className="vxr-row-count">{plural(al.plays, 'play')}</span>
            </Enter>
          ))}
        </ol>
      ),
    });
  }

  if (r.languages.length) {
    const shown = r.languages.slice(0, 4);
    out.push({
      id: 'languages',
      label: 'Your languages',
      palette: 'orange',
      copy: (
        <Head over="Your languages" title={`${shown[0].label} led the way`}>
          <Enter as="p" className="vxr-lede" slot={2}>
            {r.languages.length === 1 ? 'One language, all year.' : `You listened in ${r.languages.length} languages.`}
          </Enter>
        </Head>
      ),
      visual: (
        <ul className="vxr-bars">
          {shown.map((l, i) => (
            <Enter as="li" key={l.id} className={cn('vxr-bar-row', i === 0 && 'is-first')} slot={i + 3}>
              <span className="vxr-bar-label">{l.label}</span>
              <span className="vxr-bar" aria-hidden><Enter as="span" move="growX" slot={i + 4} style={{ width: `${Math.max(4, l.pct)}%` }} /></span>
              <span className="vxr-bar-value"><CountUp value={l.pct} duration={1400} />%</span>
            </Enter>
          ))}
        </ul>
      ),
    });
  }

  if (r.topMonth !== null) {
    const max = Math.max(1, ...r.months);
    out.push({
      id: 'months',
      label: 'Your busiest month',
      palette: 'pink',
      copy: (
        <Head over="Your busiest month" title={monthName(year, r.topMonth)}>
          <Enter as="p" className="vxr-lede" slot={2}>{plural(r.months[r.topMonth], 'play')} that month.</Enter>
        </Head>
      ),
      visual: (
        <div className="vxr-months" role="img" aria-label={`Plays per month: ${r.months.map((n, m) => `${monthName(year, m)} ${n}`).join(', ')}`}>
          {r.months.map((n, m) => (
            <span key={m} className={cn('vxr-month', m === r.topMonth && 'is-top')}>
              <span className="vxr-month-col">
                {/* The busiest month comes up last. */}
                <Enter as="span" move="growY" slot={m === r.topMonth ? 9 : 2 + m * 0.5} className="vxr-month-bar" style={{ height: `${Math.max(3, (n / max) * 100)}%` }} />
              </span>
              <span className="vxr-month-label">{monthShort(year, m)}</span>
            </span>
          ))}
        </div>
      ),
      more: r.busiestDay && (
        <Enter as="p" className="vxr-note" slot={10}>
          Your biggest day: {dateLong(r.busiestDay.ts)}, with {plural(r.busiestDay.plays, 'play')}.
        </Enter>
      ),
    });
  }

  const part = DAYPARTS.find((d) => d.id === r.daypart?.id);
  out.push({
    id: 'habits',
    label: 'Your listening habits',
    palette: 'blue',
    copy: <Head over="Your rhythm" title={r.daypart ? `You played most in the ${r.daypart.label.toLowerCase()}` : 'Your rhythm'} />,
    visual: <DayClock hours={r.hours} from={part?.from ?? 0} to={part?.to ?? 0} />,
    more: (
      <dl className="vxr-facts">
        {r.streak && (
          <Enter className="vxr-fact" slot={6}>
            <dt>Longest streak</dt>
            <dd>{r.streak.days > 1 ? `${plural(r.streak.days, 'day')} in a row` : '1 day'}</dd>
            {r.streak.days > 1 && <dd className="vxr-fact-sub">{dateLong(r.streak.from)} – {dateLong(r.streak.to)}</dd>}
          </Enter>
        )}
        {r.daypart && (
          <Enter className="vxr-fact" slot={7}>
            <dt>{r.daypart.label}</dt>
            <dd>{r.daypart.pct}% of your plays</dd>
          </Enter>
        )}
        <Enter className="vxr-fact" slot={8}>
          <dt>Days with music</dt>
          <dd>{fmt(r.activeDays)}</dd>
        </Enter>
      </dl>
    ),
  });

  out.push({
    id: 'type',
    label: 'Your listener type',
    palette: 'violet',
    behind: <CoverBurst cards={covers} playhead={playhead} />,
    copy: (
      <>
        <Enter as="p" className="vxr-over">Your listener type</Enter>
        <Enter as="h2" className="vxr-type" move="pop" slot={2}>{r.listenerType.title}</Enter>
        <Enter as="p" className="vxr-lede" slot={5}>{r.listenerType.line}</Enter>
      </>
    ),
  });
  return out;
}
