import type { Song } from '@/types';
import { searchSongs } from '@/services/api';
import type { RequestPriority } from '@/services/api/client';
import { useSettingsStore } from '@/store/settingsStore';
import { rerankSongs, secondLook, strongMatches } from './rerank';

/**
 * 1.35 — the catalogue matches titles word for word: "starboy the weeknd"
 * answered a cover with that very title and not "Starboy" by The Weeknd.
 * When its first answer does not plainly hold the song meant, the words are
 * asked again in other forms, and what truly answers them joins the list.
 * A failed second look changes nothing.
 */
export async function withSecondLook(first: Song[], query: string, ask: (variant: string) => Promise<Song[]>): Promise<Song[]> {
  const variants = secondLook(first, query);
  if (!variants.length) return first;
  const more = (await Promise.all(variants.map((v) => ask(v).catch(() => [] as Song[])))).flat();
  if (!more.length) return first;
  const have = new Set(first.map((s) => s.id));
  const found: Song[] = [];
  // Judged together with the first answer: the cover is only a cover beside the original.
  for (const s of strongMatches([...first, ...more], query)) {
    if (have.has(s.id)) continue;
    have.add(s.id);
    found.push(s);
  }
  return [...first, ...found];
}

/** Songs for words somebody typed or said, best answer first: voice, VinaX AI and the command palette. */
export async function findSongs(query: string, limit = 20, opts?: { signal?: AbortSignal; priority?: RequestPriority }): Promise<Song[]> {
  const first = await searchSongs(query, Math.max(limit, 20), opts);
  const all = await withSecondLook(first, query, (v) => searchSongs(v, 20, { ...opts, priority: 'standard' }));
  return rerankSongs(all, query, useSettingsStore.getState().pinnedLanguages).slice(0, limit);
}
