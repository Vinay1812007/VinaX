/**
 * A listener, simulated against the REAL catalogue: does Autoplay find songs
 * this person wants, keep finding new ones, and learn from a skip?
 *
 * The listener has a hidden taste. They dislike a fixed third of the artists
 * (chosen by the artist's name, so every run and every build meets the same
 * opinion) and skip those songs early; they also skip one song in ten for no
 * reason, like one finished song in eight, and finish the rest. Autoplay is
 * never told any of this: it sees only the skips, finishes and likes a real
 * device would see. History, the taste profile and the exposure ledger carry
 * over from day to day; the session's own memory does not.
 *
 * Reported per day:
 *   skipped      songs the listener left early (lower is better)
 *   again        skips of an artist already skipped earlier that day: the
 *                engine was told and did not listen (lower is better)
 *   artists      distinct lead artists heard (higher is wider)
 *   close        same artist again within four songs (lower is better)
 *   heard before songs already played on an earlier day (lower is better)
 *   film         a song from a film (or album) heard within six songs
 *   foreign      a song in a language the listener never chose
 *   stranger     picked "for an artist" who is not credited on it: a name
 *                search that matched something else
 *   respelt      the same recording as one played before, title spelt another way
 *   jump         a lurch in energy from one song to the next (over 0.4 of the scale)
 *   offMood      a song far from the energy of the song the day began with (over 0.4)
 *   prayer       a devotional song in a sitting that is not devotional
 *
 *   npx vitest run --config eval/live/vitest.config.ts
 *   SIM_PLAYS, SIM_DAYS, SIM_SEED, SIM_LANGUAGE size and place the run.
 */
import { spawn } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';
import { getSong } from '@/services/api/saavn';
import * as autoplay from '@/services/autoplay';
import { resetWalk, walkRng } from '@/services/recommendation/walk';
import { resetCandidateCache } from '@/services/recommendation/candidates';
import { recordExposure, resetExposure } from '@/services/recommendation/exposure';
import { recordComplete, recordPlay, recordSkip, resetSittingDamping } from '@/services/personalization/updater';
import { resetProfile } from '@/services/personalization/storage';
import { getSessionIntent, resetSessionIntent } from '@/services/personalization/sessionIntent';
import { resetArms } from '@/services/recommendation/arms';
import { useHistoryStore } from '@/store/historyStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useSettingsStore } from '@/store/settingsStore';
import * as rules from '@/store/queueRules';
import { useRecsDebugStore } from '@/store/recsDebugStore';
import { listenAhead } from '@/services/sound/listen';
import { soundOf } from '@/services/sound/store';
import { songKey } from '@/services/recommendation/songKey';
import { matchesStyle } from '@/services/recommendation/style';

// Node has no audio decoder: ffmpeg stands in for the browser's (the same samples, checked in Chrome).
vi.mock('@/services/sound/decode', () => ({
  canDecode: () => true,
  decodeSound: (file: ArrayBuffer) => new Promise<Float32Array>((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'quiet', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', '8000', '-']);
    const parts: Buffer[] = [];
    p.stdout.on('data', (d: Buffer) => parts.push(d));
    p.stdin.on('error', () => undefined);
    p.on('error', reject);
    p.on('close', () => {
      const b = Buffer.concat(parts);
      resolve(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))));
    });
    p.stdin.end(Buffer.from(file));
  }),
}));

const PLAYS = Number(process.env.SIM_PLAYS ?? 40);
const DAYS = Number(process.env.SIM_DAYS ?? 3);
const SEEDS = (process.env.SIM_SEED ?? 'KLmOLxT3').split(',');

const lead = (s: Song): string => (s.artists[0]?.name ?? s.subtitle ?? '').trim().toLowerCase();

/** The hidden opinion: a third of all artists, by name. */
function dislikes(artist: string): boolean {
  let h = 2166136261;
  for (const c of artist) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 3 === 0;
}

// The checks below are written out here on purpose, not imported from the
// build under test: a rule that is wrong must not also be the judge.
const fold = (v: string): string => v.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const filmOf = (s: Song): string => fold(/from\s*["“”'‘’]+([^"“”]+?)["“”'‘’]+/i.exec(s.title)?.[1] ?? (s.album?.name ?? '').replace(/[([].*$/, ''));
/** The consonants of a title, one lead artist and one length: what is left of a romanised title however it is spelt. */
const skeleton = (s: Song): string => `${fold(s.title.replace(/[([].*$/, '')).replace(/[aeiouyh\s]/g, '').replace(/(.)\1+/g, '$1')}|${lead(s)}`;
const respelling = (a: Song, b: Song): boolean => a.id !== b.id && songKey(a) !== songKey(b) && skeleton(a) === skeleton(b) && skeleton(a).split('|')[0].length >= 3 && Math.abs((a.duration ?? 0) - (b.duration ?? 0)) <= 5;
const BY_ARTIST = new Set(['favorite-artist', 'artist-deep', 'related-artist']);
/** Picked for an artist the catalogue does not credit on it. */
function stranger(song: Song): boolean {
  const row = useRecsDebugStore.getState().batches.flatMap((b) => b.rows).find((x) => x.song.id === song.id);
  if (!row || !BY_ARTIST.has(row.source) || row.source === 'related-artist') return false;
  const wanted = row.components.filter((c) => c.kind === 'artist' && c.detail).map((c) => fold(c.detail!));
  const credits = [...song.artists, ...(song.credits ?? [])].map((a) => fold(a.name));
  return wanted.some((w) => !credits.includes(w));
}

/** The builds under test differ in how many songs they keep waiting and in whether a skip reaches the waiting songs. */
type Rules = typeof rules & { REFILL_BELOW?: number; afterSkip?: (s: rules.QueueSnapshot, song: Song, streak: number) => rules.QueueSnapshot };
const queueRules: Rules = rules;

interface Day { songs: number; skipped: number; again: number; artists: number; close: number; before: number; film: number; foreign: number; stranger: number; respelt: number; prayer: number; jump: number; offMood: number; empty: number; planMs: number[] }

async function listen(seed: Song, language: string): Promise<Day[]> {
  await resetProfile();
  resetSittingDamping();
  localStorage.clear();
  sessionStorage.clear();
  useHistoryStore.setState({ entries: [] });
  useLibraryStore.setState({ favorites: [] });
  resetExposure();
  resetSessionIntent();
  resetArms();
  useSettingsStore.setState({ pinnedLanguages: [language], mutedLanguages: [], kidMode: false });
  localStorage.setItem('vinax.debug.recs', '1');
  const ever = new Set<string>();
  const heard: Song[] = [];
  const out: Day[] = [];
  const days: Song[][] = [];
  for (let day = 1; day <= DAYS; day += 1) {
    resetWalk();
    autoplay.resetAutoplay();
    resetCandidateCache();
    resetSessionIntent();
    resetSittingDamping();
    const rand = walkRng(day * 101);
    let q: rules.QueueSnapshot = { queue: [seed], runs: ['context'], index: 0 };
    const refillBelow = queueRules.REFILL_BELOW ?? 3;
    // 1.28 reads the sitting up to the song playing; 1.27 read back from the end of the queue.
    const from = () => (queueRules.REFILL_BELOW ? q.index : q.queue.length - 1);
    /** What the player store tells Autoplay: the list pressed play on, and which queue entries Autoplay put there. */
    const given = () => ({ chosen: [seed], auto: new Set(q.queue.filter((_, i) => q.runs[i] === 'autoplay').map((x) => x.id)) });
    const played: Song[] = [];
    const told = new Set<string>();
    const planMs: number[] = [];
    let skipped = 0;
    let strangers = 0;
    let again = 0;
    let empty = 0;
    for (let n = 0; n < PLAYS; n += 1) {
      if (q.queue.length - 1 - q.index < refillBelow) {
        const t0 = Date.now();
        const more = await autoplay.findAutoplaySongs(q.queue, from(), undefined, given());
        planMs.push(Date.now() - t0);
        if (!more.length) empty += 1;
        q = rules.appendAutoplay(q, more);
      }
      const song = q.queue[q.index];
      if (!song) break;
      played.push(song);
      if (n > 0 && stranger(song)) strangers += 1;
      if (process.env.SIM_TRACE && n > 0 && (stranger(song) || (song.language && song.language !== 'unknown' && song.language !== language) || matchesStyle(song, 'devotional'))) {
        const b = useRecsDebugStore.getState().batches.find((x) => x.rows.some((y) => y.song.id === song.id));
        const row = b?.rows.find((y) => y.song.id === song.id);
        // eslint-disable-next-line no-console
        console.log(`TRACE ${song.title} — ${lead(song)} [${song.language}] ${row ? `${row.source} for ${row.components.filter((c) => c.kind === 'artist' || c.kind === 'related').map((c) => c.detail).join(',')} score ${row.finalScore.toFixed(2)} lock ${b!.trace?.lock}/${b!.trace?.languagePolicy} relaxed ${b!.trace?.relaxed.join('+')}` : 'NOT FROM A PLAN'}`);
      }
      useHistoryStore.getState().addPlay(song);
      recordPlay(song);
      recordExposure([song], 'played');
      const skip = n > 0 && (dislikes(lead(song)) || rand() < 0.1);
      if (skip) {
        skipped += 1;
        if (told.has(lead(song))) again += 1;
        told.add(lead(song));
        useHistoryStore.getState().markSkipped(song.id);
        recordSkip(song, 8);
        recordExposure([song], 'skipped');
        if (queueRules.afterSkip) q = queueRules.afterSkip(q, song, getSessionIntent().skipStreak);
      } else {
        useHistoryStore.getState().markCompleted(song.id);
        recordComplete(song, song.duration ?? 200);
        recordExposure([song], 'completed');
        if (n > 0 && rand() < 0.125 && !useLibraryStore.getState().isFavorite(song.id)) useLibraryStore.getState().toggleFavorite(song);
      }
      if (q.index + 1 >= q.queue.length) {
        const more = await autoplay.findAutoplaySongs(q.queue, from(), undefined, given());
        q = rules.appendAutoplay(q, more);
      }
      q = { ...q, index: Math.min(q.index + 1, q.queue.length - 1) };
    }
    const after = played.slice(1);
    const ids = after.map((s) => s.id);
    out.push({
      songs: new Set(ids).size,
      skipped,
      again,
      artists: new Set(after.map(lead)).size,
      close: after.filter((s, i) => after.slice(Math.max(0, i - 4), i).some((p) => lead(p) === lead(s))).length,
      before: ids.filter((id) => ever.has(id)).length,
      film: after.filter((s, i) => !!filmOf(s) && after.slice(Math.max(0, i - 6), i).some((p) => filmOf(p) === filmOf(s))).length,
      foreign: after.filter((s) => s.language && s.language !== 'unknown' && s.language !== language).length,
      stranger: strangers,
      respelt: after.filter((s, i) => [...heard, ...after.slice(0, i)].some((p) => respelling(p, s))).length,
      prayer: matchesStyle(seed, 'devotional') ? 0 : after.filter((s) => matchesStyle(s, 'devotional')).length,
      jump: 0,
      offMood: 0,
      empty,
      planMs,
    });
    for (const id of ids) ever.add(id);
    heard.push(...after);
    days.push(played);
    // eslint-disable-next-line no-console
    console.log(`SIM  day ${day}: ${after.slice(0, 14).map((s) => `${s.title} — ${s.artists[0]?.name ?? '?'}${dislikes(lead(s)) ? ' ✗' : ''}`).join(' | ')}`);
  }
  // Only now, with every day over, is everything that played measured: the judge must not teach the engine.
  await listenAhead(days.flat(), 120_000);
  days.forEach((played, i) => {
    const energies = played.map((s) => soundOf(s.id)?.energy ?? null);
    const start = energies[0];
    energies.forEach((e, n) => {
      const before = energies[n - 1];
      if (n === 0 || e === null) return;
      if (typeof before === 'number' && Math.abs(e - before) > 0.4) out[i].jump += 1;
      if (start !== null && Math.abs(e - start) > 0.4) out[i].offMood += 1;
    });
    // eslint-disable-next-line no-console
    console.log(`ENERGY day ${i + 1}: ${energies.map((e) => (e === null ? '--' : e.toFixed(2).slice(1))).join(' ')}`);
  });
  return out;
}

describe('Autoplay against the live catalogue', () => {
  it('finds songs this listener wants, day after day', async () => {
    const total = { songs: 0, skipped: 0, again: 0, artists: 0, close: 0, before: 0, film: 0, foreign: 0, stranger: 0, respelt: 0, prayer: 0, jump: 0, offMood: 0, empty: 0 };
    for (const id of SEEDS) {
      const seed = await getSong(id);
      const days = await listen(seed, seed.language ?? 'telugu');
      for (const [i, d] of days.entries()) {
        // eslint-disable-next-line no-console
        console.log(`SIM ${seed.title} (${seed.language}) day ${i + 1}: ${JSON.stringify({ ...d, planMs: `${Math.round(d.planMs.reduce((a, b) => a + b, 0) / Math.max(1, d.planMs.length))} avg × ${d.planMs.length}` })}`);
        for (const k of Object.keys(total) as Array<keyof typeof total>) total[k] += d[k];
      }
    }
    // eslint-disable-next-line no-console
    console.log(`SIM TOTAL ${JSON.stringify(total)}`);
    expect(total.songs).toBeGreaterThan(0);
  });
});
