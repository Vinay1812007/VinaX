import type { Song } from '@/types';
import type { ReactNode, SyntheticEvent } from 'react';
import { Link } from 'react-router-dom';
import { PlayIcon, SparkleIcon } from '@/components/Icons';
import { RadioGlyph } from '@/features/radio/RadioGlyph';
import { bestImage, artSrcSet, FALLBACK_ART } from '@/utils/images';
import { languageLabel } from '@/constants/languages';
import { DEFAULT_HOME, type HomeDesign } from '@/services/recommendation/homeDesign';
import * as m from 'motion/react-m';
import { useTransform } from 'motion/react';
import { useCollapsingHeader } from '@/motion/useCollapsingHeader';

const onArtError = (e: SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.srcset = '';
  e.currentTarget.src = FALLBACK_ART;
};

/** Up to four distinct covers for the mix artwork (distinct by URL, so one album is not tiled four times). */
function collageArt(songs: Song[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const song of songs) {
    const src = bestImage(song.images, 250);
    if (!src || seen.has(src)) continue;
    seen.add(src);
    out.push(src);
    if (out.length === 4) break;
  }
  return out;
}

/** What the mix is made of, in plain words: its languages, most common first. */
function mixLine(songs: Song[]): string | null {
  const counts = new Map<string, number>();
  for (const s of songs) if (s.language && s.language !== 'unknown') counts.set(s.language, (counts.get(s.language) ?? 0) + 1);
  const langs = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l]) => languageLabel(l));
  return langs.length ? `${langs.join(' and ')}, familiar first` : null;
}

/** Who is in the mix: its first three lead artists, "and more" when there are others. Null for an empty mix. */
export function leadArtists(songs: Song[]): string | null {
  const names: string[] = [];
  for (const s of songs) {
    const name = s.artists?.[0]?.name?.trim();
    if (name && !names.includes(name)) names.push(name);
  }
  if (!names.length) return null;
  const shown = names.slice(0, 3);
  if (names.length > 3) return `${shown.join(', ')} and more`;
  return shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

/**
 * 9.0.0 — the top of Home: ONE obvious listening action. The Aura Mix card
 * (artwork-led, the mix's own colours behind it) with a large play button,
 * then quieter ways in — Radio, Surprise me, more mixes — and "Jump back
 * in", the songs played last, one tap to resume.
 *
 * 10.0.0 — a first visit passes `lead` (the free-music welcome, HomeWelcome):
 * it takes the opening's first column and the Aura Mix sits beside it.
 *
 * `.vx-hero` and the "Play your Aura Mix" label are load-bearing for the
 * browser tests and the guided tour.
 */
export function HomeHero({ design, songs, lead, onPlay, onRadio, onSurprise }: {
  design: HomeDesign;
  songs: Song[];
  lead?: ReactNode;
  onPlay: () => void;
  onRadio: () => void;
  onSurprise: () => void;
}) {
  const cover = songs[0] ? bestImage(songs[0].images, 350) : FALLBACK_ART;
  const collage = collageArt(songs);
  const line = mixLine(songs);
  // 1.27 — it is simply "your mix" (it used to wear the name of the look).
  const mixName = 'mix';
  // The headline says who is in it. A title the listener or the owner wrote in Customise Home still wins.
  const who = leadArtists(songs);
  const title = design.title === DEFAULT_HOME.title && who ? who : design.title;
  const description = design.description === DEFAULT_HOME.description ? 'Picked on this device from what you play and like.' : design.description;
  // 2026-12-15 — the stage: as the page scrolls the cover drifts down slower
  // than the page and its colour wash slower still (Motion useScroll +
  // useTransform, transform only; none on phones or under reduced motion).
  const { artY, artScale } = useCollapsingHeader(420);
  const washY = useTransform(artY, (v) => v * 1.6);
  return (
    <div className={lead ? 'vxh-opening is-welcome' : 'vxh-opening'}>
      {lead}
      <section className="vx-hero vxh-hero" aria-label={`Your ${mixName}`}>
        <m.img className="vxh-hero-wash" src={cover} alt="" aria-hidden decoding="async" onError={onArtError} style={{ y: washY }} />
        <m.div className={collage.length === 4 ? 'vxh-hero-art is-collage' : 'vxh-hero-art'} aria-hidden style={{ y: artY, scale: artScale }}>
          {collage.length === 4
            ? collage.map((src) => <img key={src} src={src} alt="" width={150} height={150} decoding="async" onError={onArtError} />)
            : <img src={cover} alt="" width={300} height={300} decoding="async" onError={onArtError} />}
        </m.div>
        <div className="vxh-hero-copy">
          <p className="vxh-hero-kicker"><SparkleIcon /> Your mix{songs.length > 0 && ` · ${songs.length} songs`}</p>
          <h2 className="vxh-hero-title">{title}</h2>
          <p className="vxh-hero-desc">{line ? `${line}. ` : ''}{description}</p>
          <div className="vxh-hero-actions">
            <button type="button" onClick={onPlay} disabled={!songs.length} className="vx-play-fab is-lg" data-tour="hero-play" aria-label={`Play your ${mixName}`}><PlayIcon /></button>
            <button type="button" onClick={onRadio} className="vxh-pill"><RadioGlyph /> Radio</button>
            <button type="button" onClick={onSurprise} className="vxh-pill is-quiet"><SparkleIcon /> Surprise me</button>
            <Link to="/made-for-you" className="vx-section-link vxh-hero-more">More mixes</Link>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * 2.0 — Jump back in: the songs the listener played last, as compact tiles.
 * Home shows it right under the language chips (it used to sit under the mix).
 */
export function JumpBackIn({ recent, onResume }: { recent: Song[]; onResume: (index: number) => void }) {
  if (!recent.length) return null;
  return (
    <section className="vxh-jump" aria-label="Jump back in">
      <div className="vxh-head"><h2>Jump back in</h2><Link className="vx-section-link" to="/history">History</Link></div>
      <div className="vxh-tiles">
        {recent.slice(0, 8).map((song, index) => (
          <button key={song.id} type="button" className={`vxh-tile${index >= 6 ? ' is-wide-only' : ''}`} onClick={() => onResume(index)} aria-label={`Play ${song.title}`}>
            <img src={bestImage(song.images, 150)} srcSet={artSrcSet(song.images, 150)} sizes="56px" alt="" width={56} height={56} loading="lazy" decoding="async" onError={onArtError} />
            <span className="vxh-tile-text"><span className="vxh-tile-title">{song.title}</span><span className="vxh-tile-sub">{song.subtitle}</span></span>
            <span className="vxh-disc" aria-hidden><PlayIcon /></span>
          </button>
        ))}
      </div>
    </section>
  );
}
