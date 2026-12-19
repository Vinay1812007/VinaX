/**
 * 1.35 — "Picks by VinaX AI": new songs named by an NVIDIA-hosted model from
 * a short description of the listener's taste, then looked up in VinaX's own
 * catalogue (a title that is not there, or that they have heard, is dropped).
 *
 * OFF until the listener switches it on (settings.smartPicks): it is the one
 * thing on the music side that sends anything about listening to an AI
 * service. What goes: the languages, up to 15 artist names, up to 12 songs
 * they finished or liked, and up to 60 titles to leave out. No account,
 * device or time goes with it.
 *
 * It never holds the music up. The picks found last time are read from the
 * device at once, and a new set is asked for behind them when they are old
 * or nearly used up.
 */
import type { Song } from '@/types';
import { isNativePlatform } from '@/services/native';
import { currentAccount } from '@/services/auth/google';
import { createSongResolver } from '@/features/vinaxai/engine/suggest';
import { isSongBlocked, useLibraryStore } from '@/store/libraryStore';
import { useHistoryStore } from '@/store/historyStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useReasonStore } from '@/store/reasonStore';
import { isEpisode } from '@/features/podcasts/episode';
import { hasHeard, initHeardSet } from '@/services/recommendation/heardSet';
import { songKey } from '@/services/recommendation/songKey';

const URL_PICKS = `${isNativePlatform() ? 'https://www.vinaxmusic.online/api' : '/api'}/recommendations/picks`;
export const PICKS_KEY = 'vinax.recs.ai-picks.v1';
/** Asked again after this long, or when fewer than LOW are left unheard. */
const FRESH_MS = 12 * 3_600_000;
const LOW = 6;
/** Never asked more often than this, however quickly they are used up or fail. */
const PAUSE_MS = 10 * 60_000;

interface Kept { at: number; langs: string; songs: Song[] }

function read(): Kept | null {
  try {
    const v = JSON.parse(localStorage.getItem(PICKS_KEY) ?? 'null') as Kept | null;
    return v && Array.isArray(v.songs) && typeof v.at === 'number' ? v : null;
  } catch {
    return null;
  }
}
function write(v: Kept): void {
  try {
    localStorage.setItem(PICKS_KEY, JSON.stringify(v));
  } catch {
    /* storage full: asked again next time */
  }
}
export function forgetAiPicks(): void {
  try {
    localStorage.removeItem(PICKS_KEY);
  } catch {
    /* nothing kept */
  }
}

const langsNow = (): string[] => {
  const s = useSettingsStore.getState();
  return s.pinnedLanguages.filter((l) => !s.mutedLanguages.includes(l)).slice(0, 6);
};

/** Those still worth playing: not heard, hidden, muted or explicit for a child. Read at call time. */
function playable(songs: readonly Song[]): Song[] {
  const s = useSettingsStore.getState();
  const lib = useLibraryStore.getState();
  const liked = new Set(lib.favorites.map(songKey));
  return songs.filter((x) => !hasHeard(x) && !liked.has(songKey(x)) && !(s.kidMode && x.explicit) && !(x.language && s.mutedLanguages.includes(x.language)) && !isSongBlocked(x, lib));
}

/** What is sent: built here and nowhere else. Null when there is too little to go on. Exported for tests. */
export function tasteAsk(): { languages: string[]; artists: string[]; songs: string[]; avoid: string[] } | null {
  const languages = langsNow();
  const favorites = useLibraryStore.getState().favorites.filter((s) => !isEpisode(s));
  const entries = useHistoryStore.getState().entries.filter((e) => !isEpisode(e.song));
  const good = [...entries.filter((e) => e.completed && !e.skipped).map((e) => e.song), ...favorites];
  if (!languages.length || good.length < 5) return null;
  const count = new Map<string, number>();
  for (const s of good) {
    const name = s.artists?.[0]?.name?.trim();
    if (name) count.set(name, (count.get(name) ?? 0) + 1);
  }
  const line = (s: Song) => `${s.title} — ${s.artists?.[0]?.name ?? s.subtitle}`;
  return {
    languages,
    artists: [...count].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([n]) => n),
    songs: [...new Set(good.map(line))].slice(0, 12),
    avoid: [...new Set([...entries.map((e) => e.song), ...favorites].map((s) => s.title))].slice(0, 60),
  };
}

let asking: Promise<void> | null = null;
let lastAsked = 0;

async function ask(): Promise<void> {
  const account = currentAccount();
  const body = tasteAsk();
  if (!account || !body || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  const ctl = new AbortController();
  // The server answers within 40 s (TOTAL_MS in recommendations/picks.ts).
  const timer = setTimeout(() => ctl.abort(), 50_000);
  try {
    const r = await fetch(URL_PICKS, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${account.session}` }, body: JSON.stringify(body) });
    if (!r.ok) return;
    const picks = ((await r.json()) as { picks?: Array<{ title: string; artist: string; why?: string }> }).picks ?? [];
    const found = await createSongResolver({ signal: ctl.signal }).resolve(picks);
    const seen = new Set<string>();
    const reasons: Array<[string, string]> = [];
    const songs: Song[] = [];
    found.forEach((song, i) => {
      if (!song || seen.has(songKey(song))) return;
      seen.add(songKey(song));
      songs.push(song);
      if (picks[i].why) reasons.push([song.id, `VinaX AI: ${picks[i].why}`]);
    });
    if (!useSettingsStore.getState().smartPicks || !songs.length) return;
    useReasonStore.getState().setReasons(reasons);
    write({ at: Date.now(), langs: langsNow().join(','), songs });
    for (const cb of listeners) cb();
  } catch {
    /* offline, busy or switched off: the picks already here stay */
  } finally {
    clearTimeout(timer);
  }
}

const listeners = new Set<() => void>();
/** Calls back when a new set arrives. */
export function onAiPicks(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** The picks on this device now, best first; a newer set is fetched behind them when it is time. [] while switched off. */
export async function aiPicks(now = Date.now()): Promise<Song[]> {
  if (!useSettingsStore.getState().smartPicks) return [];
  await initHeardSet().catch(() => undefined);
  const kept = read();
  const ready = kept && kept.langs === langsNow().join(',') ? playable(kept.songs) : [];
  if ((!kept || ready.length < LOW || now - kept.at > FRESH_MS) && !asking && now - lastAsked > PAUSE_MS) {
    lastAsked = now;
    asking = ask().finally(() => {
      asking = null;
    });
  }
  return ready;
}

/** Tests: forget the pause between asks. */
export function resetAiPicks(): void {
  lastAsked = 0;
  asking = null;
}
