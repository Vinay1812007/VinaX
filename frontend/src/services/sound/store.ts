import { KEYS } from '@/constants/storage-keys';
import { guardedLocalStorage } from '@/services/storage/local';

/**
 * 1.45 — how songs sound, as measured on this device (./listen.ts): energy
 * and tempo per catalogue id. Small on purpose: the app shell reads it. It
 * says what a song is like, nothing about the listener, and is never sent.
 */
export interface Sound {
  /** 0 (a lullaby) … 1 (a dance floor). */
  energy: number;
  /** Beats a minute; 0 when the song has no steady pulse. Can be double or half what a listener would tap. */
  tempo: number;
}

/** Songs kept, about 20 bytes each; the ones measured longest ago go first. */
export const SOUND_CAP = 2_000;

let sounds: Map<string, Sound> | null = null;

function load(): Map<string, Sound> {
  if (sounds) return sounds;
  sounds = new Map();
  try {
    const rows: unknown = JSON.parse((guardedLocalStorage.getItem(KEYS.sound) as string | null) ?? '[]');
    // [id, energy × 100, tempo]
    if (Array.isArray(rows)) for (const r of rows) if (Array.isArray(r) && typeof r[0] === 'string' && r[1] >= 0 && r[1] <= 100 && r[2] >= 0) sounds.set(r[0], { energy: r[1] / 100, tempo: r[2] });
  } catch {
    /* unreadable: measured again as songs come up */
  }
  return sounds;
}

/** What this song sounds like, or null when it has not been measured here. */
export function soundOf(id: string | null | undefined): Sound | null {
  return (id && load().get(id)) || null;
}

export function rememberSounds(measured: ReadonlyArray<readonly [string, Sound]>): void {
  if (!measured.length) return;
  const all = load();
  for (const [id, s] of measured) {
    all.delete(id);
    all.set(id, s);
  }
  while (all.size > SOUND_CAP) all.delete(all.keys().next().value!);
  guardedLocalStorage.setItem(KEYS.sound, JSON.stringify([...all].map(([id, s]) => [id, Math.round(s.energy * 100), Math.round(s.tempo)])));
}

/** Tests: read storage again. */
export function resetSounds(): void {
  sounds = null;
}
