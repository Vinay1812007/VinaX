import { useCallback, useEffect, useRef, useState } from 'react';
import { getVideo, searchVideosPage, type Video } from '@/services/api/videos';
import type { Song } from '@/types';
import { useDailyMix } from '@/features/home/useDailyMix';
import { useTrendingNow } from '@/features/home/useHomeShelves';
import { seededShuffle } from '@/features/home/freshRotation';
import { useSettingsStore } from '@/store/settingsStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useHistoryStore } from '@/store/historyStore';
import {
  appendReels, notePageAsked, notePageCount, playableReel, rankReels, readSeen, readStock, reelQueries, reelTaste, searchableTitle, withLead, writeStock,
  type PageBook, type ReelTaste,
} from './reels';

/** Reels asked for per search. */
const PER_QUERY = 10;
/** Rounds of searches one visit makes at most (each is about six searches). */
const MAX_ROUNDS = 30;
/** A round that adds fewer reels than this starts the next one straight away. */
const MIN_NEW = 3;
/** This many rounds in a row with nothing new: the catalogue has nothing more. */
const EMPTY_ROUNDS = 3;
/** This many rounds in a row where every search failed: give up until the listener taps Try again. */
const FAILED_ROUNDS = 3;
/** The wait before asking again after a failed round, times the failures so far. */
const RETRY_MS = 1_500;
/** After giving up: how long until Flow tries again by itself, twice as long each time up to the last value (and at once when the device comes back online). */
const SELF_RETRY_MS = 15_000;
const SELF_RETRY_MAX_MS = 240_000;
/** The very first reels show as soon as this many have come in, without waiting for the slower searches. */
const FIRST_SCREEN = 3;

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/**
 * 1.14.4 — Flow's reels. `more()` loads the next round; the page calls it
 * when the listener nears the end.
 *
 * 1.14.5 — every visit reads its own random pages of each language's video
 * list (the first page used to come first every time, so Flow always opened
 * on the same reels); only reels labelled with the listener's languages
 * join, and only titles of songs in those languages are asked; reels watched
 * before wait until nothing new is left; a round where every search failed
 * is asked again after a pause instead of ending the feed, and after a few
 * the page offers Try again.
 *
 * 1.28 — rebuilt around the wait: the feed opens on reels the last visit
 * found and never showed; with none, the first searches to answer fill the
 * screen while the slower ones are still out; every round is ranked for the
 * listener (rankReels); and a feed that gave up tries again by itself.
 *
 * 1.17.2 — `startId` (/flow?v=<id>, a shared link or a Videos card) opens
 * the feed on that video, whatever its language; the normal feed follows.
 * The video is asked at the same time as the first round, and that round
 * waits for it, so it is always the first reel and never moves.
 */
export function useFlowReels(startId: string | null = null) {
  const pinned = useSettingsStore((s) => s.pinnedLanguages);
  const muted = useSettingsStore((s) => s.mutedLanguages);
  const daily = useDailyMix();
  const trending = useTrendingNow();
  const [reels, setReels] = useState<Video[]>([]);
  const reelsRef = useRef<Video[]>([]);
  /** Moves when the languages change: a round started for the old ones stops adding. */
  const epoch = useRef(0);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const round = useRef(0);
  const busy = useRef(false);
  const asked = useRef(new Set<string>());
  const book = useRef<PageBook>(new Map());
  /** Reels watched on an earlier visit, held back until nothing new is left. */
  const held = useRef<Video[]>([]);
  const [seen] = useState(readSeen);
  const [salt] = useState(() => Math.floor(Math.random() * 1_000_000));
  const titles = useRef<string[]>([]);
  /** Whose videos come first: read once per visit. */
  const [taste] = useState<ReelTaste>(() => reelTaste(useLibraryStore.getState().favorites, useHistoryStore.getState().entries.map((e) => e.song)));
  /** The asked-for video while it loads (rounds wait for it so it stays first). */
  const lead = useRef<Promise<void> | null>(null);
  const [leadMissing, setLeadMissing] = useState(false);

  const langs = (pinned.length ? pinned : ['telugu', 'hindi']).map((l) => l.toLowerCase()).filter((l) => !muted.includes(l));
  const langKey = langs.join(',');
  const langsRef = useRef(langs);
  langsRef.current = langs;

  // The titles to look up: liked songs (shuffled per visit), then the Daily mix and Trending,
  // only songs in the listener's languages (a liked English song finds English videos).
  useEffect(() => {
    const want = new Set(langKey.split(','));
    const mine = (s: Song) => !!s.language && want.has(s.language.toLowerCase());
    const liked = seededShuffle(useLibraryStore.getState().favorites.filter(mine).slice(0, 80), salt).slice(0, 20);
    const list = [...liked, ...(daily.data ?? []).filter(mine), ...(trending.data ?? []).filter(mine)].map((s) => s.title);
    const seenTitles = new Set<string>();
    titles.current = seededShuffle(list, salt + 1).filter((t) => {
      const k = searchableTitle(t).toLowerCase();
      if (!k || seenTitles.has(k)) return false;
      seenTitles.add(k);
      return true;
    });
  }, [daily.data, trending.data, salt, langKey]);

  /** `once`: a try Flow makes by itself asks one round, not three. */
  const more = useCallback(async (once = false): Promise<void> => {
    if (busy.current || round.current >= MAX_ROUNDS) return;
    const mine = epoch.current;
    busy.current = true;
    setLoading(true);
    try {
      let added = 0;
      let empty = 0;
      let failures = 0;
      // A round of repeats simply asks the next round.
      while (added < MIN_NEW && round.current < MAX_ROUNDS && mine === epoch.current) {
        const plan = reelQueries({
          languages: langsRef.current,
          titles: titles.current,
          round: round.current,
          asked: asked.current,
          book: book.current,
          rand: Math.random,
        });
        round.current += 1;
        for (const q of plan) {
          asked.current.add(q.query.toLowerCase());
          notePageAsked(book.current, q);
        }
        const before = reelsRef.current.length;
        const opts = { languages: langsRef.current, seen };
        const year = new Date().getFullYear();
        let pool: Video[] = [];
        /** Rank what has come in so far and put it at the end of the feed. */
        const join = (): void => {
          const batch = appendReels(reelsRef.current, rankReels(pool, taste, year, Math.random), opts);
          pool = [];
          held.current.push(...batch.held);
          if (batch.reels === reelsRef.current) return;
          reelsRef.current = batch.reels;
          setReels(batch.reels);
        };
        const answers = await Promise.all(plan.map(async (q) => {
          const a = await searchVideosPage(q.query, q.page, PER_QUERY);
          if (a && mine === epoch.current) {
            pool.push(...a.results);
            // An empty screen does not wait for the slowest search (an asked-for video still goes first).
            if (!lead.current && !reelsRef.current.length && appendReels([], pool, opts).reels.length >= FIRST_SCREEN) join();
          }
          return a;
        }));
        if (lead.current) await lead.current;
        if (mine !== epoch.current) return;
        if (answers.every((a) => a === null)) {
          // Offline, or the catalogue hiccuped: not "nothing more". Ask again after a pause.
          failures += 1;
          round.current -= 1;
          if (once || failures >= FAILED_ROUNDS) {
            setFailed(true);
            break;
          }
          await wait(RETRY_MS * failures);
          continue;
        }
        failures = 0;
        setFailed(false);
        answers.forEach((a, k) => a && notePageCount(book.current, plan[k].query, a.total, PER_QUERY));
        join();
        if (reelsRef.current.length === before && held.current.length) {
          // Nothing new this round: the reels watched before may join now.
          const again = appendReels(reelsRef.current, held.current, { ...opts, includeSeen: true }).reels;
          held.current = [];
          reelsRef.current = again;
          setReels(again);
        }
        const gained = reelsRef.current.length - before;
        added += gained;
        empty = gained ? 0 : empty + 1;
        if (round.current >= MAX_ROUNDS || empty >= EMPTY_ROUNDS) {
          setDone(true);
          break;
        }
      }
    } finally {
      if (mine === epoch.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }, [seen, taste]);

  const start = useCallback(() => {
    epoch.current += 1;
    busy.current = false;
    round.current = 0;
    asked.current = new Set();
    book.current = new Map();
    held.current = [];
    // Reels found last time and never reached play now; the search runs behind them.
    reelsRef.current = startId ? [] : readStock(langsRef.current, seen);
    setReels(reelsRef.current);
    setDone(false);
    setFailed(false);
    setLeadMissing(false);
    lead.current = null;
    if (startId) {
      const mine = epoch.current;
      lead.current = getVideo(startId).then(
        (v) => {
          if (mine !== epoch.current) return;
          if (!playableReel(v)) {
            setLeadMissing(true);
            return;
          }
          const next = withLead(reelsRef.current, v);
          reelsRef.current = next;
          setReels(next);
        },
        () => {
          if (mine === epoch.current) setLeadMissing(true);
        },
      );
    }
    void more();
  }, [more, seen, startId]);

  // First screen; a language change starts over.
  useEffect(() => {
    start();
  }, [langKey, start]);

  // Leaving (or hiding) Flow: what was found and not watched opens the next visit.
  useEffect(() => {
    const keep = () => writeStock(reelsRef.current);
    document.addEventListener('visibilitychange', keep);
    return () => {
      document.removeEventListener('visibilitychange', keep);
      keep();
    };
  }, []);

  // Gave up: try again after a while, and as soon as the device is back online.
  useEffect(() => {
    if (!failed) return;
    let pause = SELF_RETRY_MS;
    let timer = 0;
    /** The time came while the app was hidden: ask when the listener is back. */
    let due = false;
    const plan = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(again, pause);
      pause = Math.min(pause * 2, SELF_RETRY_MAX_MS);
    };
    const again = () => {
      due = document.hidden;
      if (due) return;
      void more(true);
      plan();
    };
    const back = () => {
      if (due && !document.hidden) again();
    };
    plan();
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', back);
    };
  }, [failed, more]);

  // Only an empty feed says so; with reels on screen the retry runs quietly. A
  // try Flow makes by itself keeps "try again" on screen instead of the wait.
  return { reels, loading: loading && !failed, done: done || failed, failed: failed && !reels.length, leadMissing, more, retry: start };
}
