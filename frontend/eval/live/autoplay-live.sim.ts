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
 *
 *   npx vitest run --config eval/live/vitest.config.ts
 *   SIM_PLAYS, SIM_DAYS, SIM_SEED, SIM_LANGUAGE size and place the run.
 */
import { describe, expect, it } from 'vitest';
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

/** The builds under test differ in how many songs they keep waiting and in whether a skip reaches the waiting songs. */
type Rules = typeof rules & { REFILL_BELOW?: number; afterSkip?: (s: rules.QueueSnapshot, song: Song, streak: number) => rules.QueueSnapshot };
const queueRules: Rules = rules;

interface Day { songs: number; skipped: number; again: number; artists: number; close: number; before: number; empty: number; planMs: number[] }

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
  const ever = new Set<string>();
  const out: Day[] = [];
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
    const played: Song[] = [];
    const told = new Set<string>();
    const planMs: number[] = [];
    let skipped = 0;
    let again = 0;
    let empty = 0;
    for (let n = 0; n < PLAYS; n += 1) {
      if (q.queue.length - 1 - q.index < refillBelow) {
        const t0 = Date.now();
        const more = await autoplay.findAutoplaySongs(q.queue, from());
        planMs.push(Date.now() - t0);
        if (!more.length) empty += 1;
        q = rules.appendAutoplay(q, more);
      }
      const song = q.queue[q.index];
      if (!song) break;
      played.push(song);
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
        const more = await autoplay.findAutoplaySongs(q.queue, from());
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
      empty,
      planMs,
    });
    for (const id of ids) ever.add(id);
    // eslint-disable-next-line no-console
    console.log(`SIM  day ${day}: ${after.slice(0, 14).map((s) => `${s.title} — ${s.artists[0]?.name ?? '?'}${dislikes(lead(s)) ? ' ✗' : ''}`).join(' | ')}`);
  }
  return out;
}

describe('Autoplay against the live catalogue', () => {
  it('finds songs this listener wants, day after day', async () => {
    const total = { songs: 0, skipped: 0, again: 0, artists: 0, close: 0, before: 0, empty: 0 };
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
