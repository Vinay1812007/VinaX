import type { Song } from '@/types';
import { isEpisode } from '@/features/podcasts/episode';
import { networkFacts } from '@/services/audio/quality';
import { isOfflineForSure } from '@/services/network';
import { useSettingsStore } from '@/store/settingsStore';
import { canDecode, decodeSound } from './decode';
import { measureSound } from './measure';
import { rememberSounds, soundOf, type Sound } from './store';

/**
 * 1.45 — listening ahead: measure the songs that may play next, before they
 * do. The catalogue keeps a 12 kbps copy of every song; the first 160 KB of
 * it (about 100 seconds) measure as well as the whole song, and cost about a
 * fiftieth of playing it. Each song is measured once and remembered.
 *
 * Never with Data saver on (the app's or the browser's), on a 2G connection
 * or offline. The song's file comes from where the music itself comes from;
 * nothing is sent anywhere.
 */
export const HEAD_BYTES = 160 * 1024;
const AT_ONCE = 4;
/** One song that hangs does not hold a place for long. */
const SONG_TIMEOUT_MS = 6_000;

/** This many failures with no success: this browser cannot do it (or the files changed), so no more data is spent this session. */
export const GIVE_UP_AFTER = 6;

/** Songs that could not be measured this session: not tried again. */
const failed = new Set<string>();
let everWorked = false;
const underway = new Map<string, Promise<void>>();

export function mayListenAhead(): boolean {
  if (!everWorked && failed.size >= GIVE_UP_AFTER) return false;
  if (!canDecode() || isOfflineForSure() || useSettingsStore.getState().dataSaver) return false;
  const net = networkFacts();
  return !net.saveData && !/2g/.test(net.effectiveType ?? '');
}

/** Address of the song's 12 kbps copy, null when there is none. */
export function smallestCopy(song: Song): string | null {
  const audio = Array.isArray(song.audio) ? song.audio : [];
  const own = audio.find((a) => a?.quality === '12kbps')?.url;
  if (own) return own;
  const any = audio.find((a) => /^https:\/\/[a-z]+\.saavncdn\.com\/.+_\d+\.mp4$/.test(a?.url ?? ''))?.url;
  return any ? any.replace(/_\d+\.mp4$/, '_12.mp4') : null;
}

async function measure(url: string): Promise<Sound | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), SONG_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { range: `bytes=0-${HEAD_BYTES - 1}` }, signal: abort.signal });
    if (!res.ok) return null;
    return await measureSound(await decodeSound(await res.arrayBuffer()), abort.signal);
  } finally {
    clearTimeout(timer);
  }
}

function listenTo(song: Song): Promise<void> {
  const going = underway.get(song.id);
  if (going) return going;
  const url = smallestCopy(song);
  const work = (async () => {
    const sound = url ? await measure(url).catch(() => null) : null;
    if (sound) {
      everWorked = true;
      rememberSounds([[song.id, sound]]);
    } else if (!isOfflineForSure()) failed.add(song.id);
  })().finally(() => underway.delete(song.id));
  underway.set(song.id, work);
  return work;
}

/**
 * Measure those of `songs` not known yet, first ones first. Resolves when all
 * are done or after `budgetMs`, whichever comes first; what is under way then
 * still finishes and is remembered, and nothing new is started. Never throws.
 */
export async function listenAhead(songs: readonly Song[], budgetMs: number, signal?: AbortSignal): Promise<void> {
  if (!mayListenAhead()) return;
  const todo = songs.filter((s) => s?.id && !soundOf(s.id) && !failed.has(s.id) && !isEpisode(s));
  if (!todo.length) return;
  let over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => { timer = setTimeout(resolve, budgetMs); });
  const lane = async (): Promise<void> => {
    while (todo.length && !over && !signal?.aborted && mayListenAhead()) await listenTo(todo.shift()!);
  };
  await Promise.race([Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, lane)), deadline]);
  over = true;
  clearTimeout(timer);
}

/** Tests. */
export function resetListening(): void {
  failed.clear();
  everWorked = false;
  underway.clear();
}
