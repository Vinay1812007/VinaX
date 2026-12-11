/**
 * A listener, simulated against the REAL catalogue: does Autoplay keep
 * finding new songs, and do they stay close to the listener?
 *
 * Each "day" the listener starts the same song and lets Autoplay run for
 * SIM_PLAYS songs, finishing most and skipping some (a fixed, seeded
 * pattern: this measures variety and rule-keeping, not enjoyment). History,
 * the taste profile and the exposure ledger carry over from day to day, as on
 * a real device; the session's own memory (the bank, the plan counter) does
 * not. The same days are run twice: with the 1.20 catalogue ladder alone
 * ("before") and with the taste plan ("after").
 *
 * Reported per day: distinct songs and lead artists, how many songs were
 * already played on an earlier day, the languages, and how long a plan took.
 */
import { describe, expect, it } from 'vitest';
import type { Song } from '@/types';
import { getSong } from '@/services/api/saavn';
import { catalogueLadder, findAutoplaySongs, pickAutoplay, resetAutoplay, AUTOPLAY_BATCH } from '@/services/autoplay';
import { resetWalk } from '@/services/recommendation/walk';
import { resetCandidateCache } from '@/services/recommendation/candidates';
import { recordExposure, resetExposure } from '@/services/recommendation/exposure';
import { recordComplete, recordPlay, recordSkip } from '@/services/personalization/updater';
import { noteSessionEvent, resetSessionIntent } from '@/services/personalization/sessionIntent';
import { resetArms } from '@/services/recommendation/arms';
import { useHistoryStore } from '@/store/historyStore';
import { useSettingsStore } from '@/store/settingsStore';
import { walkRng } from '@/services/recommendation/walk';

const PLAYS = Number(process.env.SIM_PLAYS ?? 40);
const DAYS = Number(process.env.SIM_DAYS ?? 3);
const SEED_ID = process.env.SIM_SEED ?? 'KLmOLxT3';
const LANGUAGE = process.env.SIM_LANGUAGE ?? 'telugu';

type Finder = (queue: Song[], index: number) => Promise<Song[]>;

interface DayReport { day: number; songs: number; artists: number; repeatsOfEarlierDays: number; repeatsWithinDay: number; languages: Record<string, number>; planMs: number[]; skipped: number }

const lead = (s: Song): string => (s.artists[0]?.name ?? s.subtitle ?? '').trim().toLowerCase();

function wipeDevice(): void {
  localStorage.clear();
  sessionStorage.clear();
  useHistoryStore.setState({ entries: [] });
  resetExposure();
  resetSessionIntent();
  resetArms();
  useSettingsStore.setState({ pinnedLanguages: [LANGUAGE], mutedLanguages: [], kidMode: false });
}

async function listen(seed: Song, find: Finder, label: string): Promise<DayReport[]> {
  wipeDevice();
  const everPlayed = new Set<string>();
  const reports: DayReport[] = [];
  for (let day = 1; day <= DAYS; day += 1) {
    // A new session: the app was closed overnight.
    resetWalk();
    resetAutoplay();
    resetCandidateCache();
    resetSessionIntent();
    const rand = walkRng(day * 101);
    const queue: Song[] = [seed];
    const today: Song[] = [];
    const planMs: number[] = [];
    let skipped = 0;
    for (let index = 0; index < PLAYS; index += 1) {
      if (queue.length - 1 - index <= 2) {
        const t0 = Date.now();
        const more = pickAutoplay(await find(queue, queue.length - 1), queue, AUTOPLAY_BATCH, { recent: 0, avoid: queue.slice(index) });
        planMs.push(Date.now() - t0);
        queue.push(...more);
      }
      const song = queue[index];
      if (!song) break;
      today.push(song);
      useHistoryStore.getState().addPlay(song);
      recordPlay(song);
      recordExposure([song], 'played');
      // The listener: skips one song in five, and anything not in their language.
      const skip = index > 0 && (rand() < 0.2 || (!!song.language && song.language !== 'unknown' && song.language !== LANGUAGE));
      if (skip) {
        skipped += 1;
        useHistoryStore.getState().markSkipped(song.id);
        recordSkip(song, 8);
        recordExposure([song], 'skipped');
        noteSessionEvent('skip', song);
      } else {
        useHistoryStore.getState().markCompleted(song.id);
        recordComplete(song, song.duration ?? 200);
        recordExposure([song], 'completed');
        noteSessionEvent('complete', song);
      }
    }
    const played = today.slice(1); // the seed is the listener's own choice
    const ids = played.map((s) => s.id);
    const languages: Record<string, number> = {};
    for (const s of played) languages[s.language ?? 'unknown'] = (languages[s.language ?? 'unknown'] ?? 0) + 1;
    reports.push({
      day,
      songs: new Set(ids).size,
      artists: new Set(played.map(lead)).size,
      repeatsOfEarlierDays: ids.filter((id) => everPlayed.has(id)).length,
      repeatsWithinDay: ids.length - new Set(ids).size,
      languages,
      planMs,
      skipped,
    });
    for (const id of ids) everPlayed.add(id);
    // eslint-disable-next-line no-console
    console.log(`[${label}] day ${day}: ${played.slice(0, 12).map((s) => `${s.title} — ${s.artists[0]?.name ?? '?'}`).join(' | ')}`);
  }
  return reports;
}

describe('Autoplay against the live catalogue', () => {
  it('keeps finding new songs day after day', async () => {
    const seed = await getSong(SEED_ID);
    expect(seed?.id).toBe(SEED_ID);
    const before = await listen(seed, (queue, index) => catalogueLadder(queue, queue.slice(Math.max(0, index - 4), index + 1).reverse()), 'before');
    const after = await listen(seed, (queue, index) => findAutoplaySongs(queue, index), 'after');
    const row = (r: DayReport): string => `day ${r.day}: ${r.songs} songs, ${r.artists} artists, ${r.repeatsOfEarlierDays} heard on an earlier day, ${r.repeatsWithinDay} twice today, skipped ${r.skipped}, languages ${JSON.stringify(r.languages)}, plan ${Math.round(r.planMs.reduce((a, b) => a + b, 0) / Math.max(1, r.planMs.length))} ms avg (${Math.max(0, ...r.planMs)} max)`;
    // eslint-disable-next-line no-console
    console.log(['', `Seed: ${seed.title} — ${seed.artists[0]?.name}; ${PLAYS} plays a day for ${DAYS} days`, 'BEFORE (catalogue ladder)', ...before.map(row), 'AFTER (taste plan)', ...after.map(row), ''].join('\n'));
    expect(after.every((r) => r.repeatsWithinDay === 0)).toBe(true);
  });
});
