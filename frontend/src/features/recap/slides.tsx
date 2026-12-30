import type { ReactNode } from 'react';
import type { Song } from '@/types';
import { CountUp } from '@/motion/primitives';
import { cn } from '@/utils/cn';
import { initialOf } from '@/features/stats/artwork';
import { DAYPARTS, type DaypartId, type YearRecap } from './recap';
import { coverOf, type CoverCard } from './covers';
import { Enter } from './Enter';
import { raceOf } from './race';
import type { ScreenId } from './soundtrack';
import { AlbumColumns, Cover, CoverColumns, DayClock, DecadeColumns, Letters, MonthColumns, Race, Strips } from './visuals';

/**
 * The recap's screens, in up to three parts. Phones stack them (copy, visual,
 * more) and the visual takes whatever height is left; a wide window puts copy
 * and more on the left and the visual on the right (styles/pages/recap.css).
 *
 * Each screen is one flat colour (`palette`), from the paint of hand-made
 * film posters: marigold, rani pink, peacock, vermilion, indigo, night.
 */
export type Palette = 'night' | 'indigo' | 'marigold' | 'rani' | 'peacock' | 'vermilion';
export interface Slide {
  id: ScreenId;
  label: string;
  palette: Palette;
  /** Milliseconds on screen, when not the usual. */
  ms?: number;
  copy?: ReactNode;
  visual?: ReactNode;
  more?: ReactNode;
}

/** The guess: which of the top songs was played most. */
export interface Guess {
  picked: string | null;
  onPick: (id: string) => void;
  /** Number one can be heard while they choose. */
  heard: boolean;
}

const fmt = (n: number): string => n.toLocaleString();
export const plural = (n: number, one: string, many = `${one}s`): string => `${fmt(n)} ${n === 1 ? one : many}`;
const dateLong = (ts: number): string => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
const monthName = (year: number, m: number): string => new Date(year, m, 1).toLocaleDateString(undefined, { month: 'long' });
export const artistLine = (s: Song): string => s.artists?.map((a) => a.name).filter(Boolean).join(', ') || s.subtitle || '';

/** A language in its own letters, for the ones most played here. */
const NATIVE: Record<string, string> = {
  telugu: 'తెలుగు', hindi: 'हिन्दी', tamil: 'தமிழ்', kannada: 'ಕನ್ನಡ', malayalam: 'മലയാളം', punjabi: 'ਪੰਜਾਬੀ', marathi: 'मराठी',
  bengali: 'বাংলা', gujarati: 'ગુજરાતી', urdu: 'اردو', odia: 'ଓଡ଼ିଆ', assamese: 'অসমীয়া', bhojpuri: 'भोजपुरी', nepali: 'नेपाली', sanskrit: 'संस्कृतम्',
};

const WHEN: Record<DaypartId, string> = { late: 'late at night', morning: 'in the morning', afternoon: 'in the afternoon', evening: 'in the evening', night: 'at night' };
const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

const MINUTES_PER_DAY = 1440;
/** The minutes as something to picture. */
export function endToEnd(minutes: number): string {
  if (minutes < 120) return 'Every one of them counted.';
  if (minutes < MINUTES_PER_DAY) return `That is ${plural(Math.floor(minutes / 60), 'hour')}, end to end.`;
  const days = Math.floor(minutes / MINUTES_PER_DAY);
  const hours = Math.floor((minutes % MINUTES_PER_DAY) / 60);
  return `That is ${plural(days, 'day')}${hours ? ` and ${plural(hours, 'hour')}` : ''}, end to end.`;
}

/** The guess stays longer than a screen that is only read. */
export const GUESS_MS = 11_000;
const OPTIONS = 3;
/** The songs to choose from: number one and the two behind it, in an order that gives nothing away. Null when there is no clear answer. */
export function guessOptions(r: YearRecap): Song[] | null {
  const [one, two, three] = r.topSongs;
  if (!one || !two || !three || one.plays <= two.plays) return null;
  const songs = r.topSongs.slice(0, OPTIONS).map((t) => t.song);
  if (new Set(songs.map((s) => s.title.trim().toLowerCase())).size < OPTIONS) return null;
  return [...songs].sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

function Title({ children, slot = 0 }: { children: ReactNode; slot?: number }) {
  return <Enter as="h2" className="vxr-title" slot={slot}>{children}</Enter>;
}

function Lede({ children, slot = 1 }: { children: ReactNode; slot?: number }) {
  return <Enter as="p" className="vxr-lede" slot={slot}>{children}</Enter>;
}

/** A song by name, under its picture. */
function Named({ title, sub, slot }: { title: string; sub?: string; slot: number }) {
  return (
    <>
      <Enter as="p" className="vxr-name" slot={slot}>{title}</Enter>
      {sub && <Enter as="p" className="vxr-sub" slot={slot + 1}>{sub}</Enter>}
    </>
  );
}

/** Every screen between the opening and the summary (both drawn by RecapStory). */
export function buildSlides(r: YearRecap, covers: readonly CoverCard[], guess: Guess): Slide[] {
  const out: Slide[] = [];
  const year = r.year;
  const minutes = fmt(r.minutes);

  out.push({
    id: 'minutes',
    label: 'Minutes listened',
    palette: 'marigold',
    copy: (
      <>
        <h2 className="vxr-figure">
          <Letters text={minutes} />
          <span className="sr-only">{r.estimated ? 'About ' : ''}{minutes} </span>
          <Enter as="span" className="vxr-unit" slot={3}>minutes of music</Enter>
        </h2>
        <Lede slot={4}>{endToEnd(r.minutes)} {plural(r.plays, 'play')} on {plural(r.activeDays, 'day')}, {plural(r.uniqueSongs, 'different song')}.</Lede>
        {r.estimated && <Enter as="p" className="vxr-note" slot={5}>Some minutes are estimated from song lengths.</Enter>}
      </>
    ),
    visual: <CoverColumns cards={covers} />,
  });

  if (r.firstSong) {
    const { song, ts } = r.firstSong;
    out.push({
      id: 'first',
      label: `First song of ${year}`,
      palette: 'rani',
      copy: (
        <>
          <Title>Your {year} started with this song</Title>
          <Lede>{dateLong(ts)}, {new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</Lede>
        </>
      ),
      visual: <Strips src={coverOf(song, 500)} initial={initialOf(song.title)} />,
      more: <Named title={song.title} sub={artistLine(song)} slot={4} />,
    });
  }

  const options = guessOptions(r);
  const one = r.topSongs[0];
  if (options) {
    out.push({
      id: 'guess',
      label: 'Guess your number one',
      palette: 'indigo',
      ms: GUESS_MS,
      copy: (
        <>
          <Title>One song beat all the others</Title>
          <Lede>{guess.heard ? 'You are hearing it now. Which one is it?' : 'Which one did you play most?'}</Lede>
        </>
      ),
      visual: (
        <div className={cn('vxr-options', guess.picked && 'is-done')}>
          {options.map((s, i) => (
            <Enter key={s.id} className="vxr-option-slot" move={i % 2 ? 'fly' : 'flyBack'} slot={i + 2}>
              <button
                type="button"
                className={cn('vxr-option', guess.picked && s.id === one.song.id && 'is-right', guess.picked === s.id && 'is-picked')}
                aria-pressed={guess.picked === s.id}
                onClick={() => guess.onPick(s.id)}
              >
                <Cover song={s} px={250} />
                <span className="vxr-row-text">
                  <span className="vxr-row-title">{s.title}</span>
                  <span className="vxr-row-sub">{artistLine(s)}</span>
                </span>
              </button>
            </Enter>
          ))}
        </div>
      ),
    });
  }

  if (one) {
    const mins = one.song.duration ? Math.round((one.song.duration * one.plays) / 60) : 0;
    const wrong = options && guess.picked && guess.picked !== one.song.id;
    out.push({
      id: 'topsong',
      label: `Your song of ${year}`,
      palette: 'vermilion',
      copy: (
        <>
          <Title>Your song of {year}</Title>
          {options && guess.picked && <Lede>{wrong ? 'Not the one you picked. This one was ahead.' : 'You knew it.'}</Lede>}
        </>
      ),
      visual: <Strips src={coverOf(one.song, 500)} initial={initialOf(one.song.title)} />,
      more: (
        <>
          <Named title={one.song.title} sub={artistLine(one.song)} slot={4} />
          <Lede slot={6}>You played it <strong>{plural(one.plays, 'time')}</strong>{mins > 1 ? `, about ${plural(mins, 'minute')} of it.` : '.'}</Lede>
        </>
      ),
    });

    const top = r.topSongs.slice(0, 5);
    out.push({
      id: 'songs',
      label: 'Your top songs',
      palette: 'peacock',
      copy: <Title>Your top songs</Title>,
      // A countdown: the last of them first, number one at the end.
      visual: (
        <ol className="vxr-list">
          {top.map((t, i) => {
            const slot = top.length - i;
            return (
              <Enter as="li" key={t.song.id} className="vxr-row" move={i % 2 ? 'fly' : 'flyBack'} slot={slot}>
                <span className="vxr-rank" aria-hidden><Letters text={String(i + 1)} slot={slot} /></span>
                <Cover song={t.song} />
                <span className="vxr-row-text">
                  <span className="vxr-row-title">{t.song.title}</span>
                  <span className="vxr-row-sub">{artistLine(t.song)}</span>
                  <span className="vxr-row-bar" aria-hidden><Enter as="span" className={`vxr-tone-${i + 1}`} move="growX" slot={slot + 2} style={{ width: `${(t.plays / top[0].plays) * 100}%` }} /></span>
                </span>
                <span className="vxr-row-count">{plural(t.plays, 'play')}</span>
              </Enter>
            );
          })}
        </ol>
      ),
    });
  }

  if (raceOf(r.topArtists)) {
    out.push({
      id: 'race',
      label: 'Your top artists, month by month',
      palette: 'night',
      ms: 9000,
      copy: <Title>{COUNT_WORDS[r.topArtists.length]} artists, one race</Title>,
      visual: <Race artists={r.topArtists} year={year} />,
    });
  }

  const lead = r.topArtists[0];
  if (lead) {
    out.push({
      id: 'artist',
      label: 'Your top artist',
      palette: 'marigold',
      copy: (
        <>
          <Title>{lead.name}</Title>
          <Lede>Your top artist of {year}, with {plural(lead.plays, 'play')}.</Lede>
        </>
      ),
      visual: <Strips src={lead.image ?? coverOf(lead.song, 500)} initial={initialOf(lead.name)} />,
      more: <Enter as="p" className="vxr-lede" slot={5}>Most of all, <strong>{lead.song.title}</strong>.</Enter>,
    });
  }

  if (r.topAlbums.length >= 2) {
    out.push({
      id: 'albums',
      label: 'Your top albums',
      palette: 'rani',
      copy: <Title>The albums you went back to</Title>,
      visual: <AlbumColumns albums={r.topAlbums} />,
      more: (
        <ol className="vxr-lines">
          {r.topAlbums.map((al, i) => (
            <Enter as="li" key={`${al.id}-${al.name}`} className="vxr-line" slot={i * 0.5 + 6}>
              <span className="vxr-line-rank" aria-hidden>{i + 1}</span>
              <span className="vxr-line-text"><strong>{al.name}</strong>{al.by && <> {al.by}</>}</span>
              <span className="vxr-line-count">{plural(al.plays, 'play')}</span>
            </Enter>
          ))}
        </ol>
      ),
    });
  }

  if (r.era) {
    const { middle, decades } = r.era;
    out.push({
      id: 'era',
      label: 'The years your music comes from',
      palette: 'indigo',
      copy: (
        <>
          <h2 className="vxr-figure">
            <Letters text={String(middle)} />
            <span className="sr-only">{middle} </span>
            <Enter as="span" className="vxr-unit" slot={3}>is the middle of your music</Enter>
          </h2>
          <Lede slot={4}>Half of your plays were songs from {middle} or earlier, half from {middle} or later.</Lede>
        </>
      ),
      visual: <DecadeColumns decades={decades} />,
    });
  }

  if (r.languages.length) {
    const shown = r.languages.slice(0, 4);
    out.push({
      id: 'languages',
      label: 'Your languages',
      palette: 'night',
      copy: <Title>{r.languages.length === 1 ? `All of it in ${shown[0].label}` : `Your music spoke ${r.languages.length} languages`}</Title>,
      visual: (
        <ul className="vxr-bands">
          {shown.map((l, i) => (
            <Enter as="li" key={l.id} className={`vxr-band vxr-tone-${i + 1}`} move={i % 2 ? 'fly' : 'flyBack'} slot={i + 1} style={{ flexGrow: Math.max(4, l.pct) }}>
              <span className="vxr-band-name">{l.label}</span>
              {NATIVE[l.id] && <span className="vxr-band-native" aria-hidden>{NATIVE[l.id]}</span>}
              <span className="vxr-band-value"><CountUp value={l.pct} duration={1400} />%</span>
            </Enter>
          ))}
        </ul>
      ),
    });
  }

  if (r.topMonth !== null) {
    out.push({
      id: 'months',
      label: 'Your busiest month',
      palette: 'vermilion',
      copy: (
        <>
          <Title>{monthName(year, r.topMonth)} was your loudest month</Title>
          <Lede>
            {plural(r.months[r.topMonth], 'play')}.
            {r.busiestDay && <> Your biggest day was {dateLong(r.busiestDay.ts)}, with {fmt(r.busiestDay.plays)}.</>}
          </Lede>
        </>
      ),
      visual: <MonthColumns months={r.months} top={r.topMonth} song={r.monthSong} year={year} />,
    });
  }

  const part = DAYPARTS.find((d) => d.id === r.daypart?.id);
  const streak = r.streak && r.streak.days > 1 ? r.streak : null;
  out.push({
    id: 'habits',
    label: 'Your listening habits',
    palette: 'peacock',
    copy: (
      <>
        <Title>{r.daypart ? `You pressed play most ${WHEN[r.daypart.id]}` : 'Your day in music'}</Title>
        {r.daypart && <Lede>{r.daypart.pct}% of your plays.</Lede>}
      </>
    ),
    visual: <DayClock hours={r.hours} from={part?.from ?? 0} to={part?.to ?? 0} />,
    more: streak && (
      <Lede slot={6}>Your longest streak was <strong>{plural(streak.days, 'day')} in a row</strong>, {dateLong(streak.from)} to {dateLong(streak.to)}.</Lede>
    ),
  });

  out.push({
    id: 'type',
    label: `Your listener type: ${r.listenerType.title}`,
    palette: 'rani',
    copy: (
      <>
        <Title>You are {r.listenerType.title.startsWith('The ') ? 'the' : ''}<span className="sr-only"> {r.listenerType.title.replace(/^The /, '')}</span></Title>
        <div className="vxr-type">
          {typeLines(r.listenerType.title).map((line, i) => <Letters key={line} text={line} slot={i * 2 + 1} />)}
        </div>
        <Lede slot={7}>{r.listenerType.line}</Lede>
      </>
    ),
  });
  return out;
}

/** "The Everyday Listener" → EVERYDAY / LISTENER: one line per word, so each is as big as the screen allows. */
export function typeLines(title: string): string[] {
  return title.replace(/^The /, '').toUpperCase().split(/[\s-]+/).filter(Boolean);
}
