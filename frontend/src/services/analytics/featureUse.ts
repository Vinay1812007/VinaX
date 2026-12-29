/**
 * Which parts of the app get used (the console's Feature Use page). Each part
 * is marked once per device and day, with the listener's usage sharing on; a
 * mark says only that the part was opened, never what was done in it.
 * The keys are the server's COUNTED_FEATURES.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { KEYS } from '@/constants/storage-keys';
import { getLocal, setLocal } from '@/services/storage/local';

export type CountedFeature = 'flow' | 'puzzle' | 'karaoke' | 'disco' | 'listenTogether' | 'party' | 'drive' | 'radio' | 'lyrics' | 'downloads' | 'podcasts' | 'recap' | 'search' | 'friends';

/** The part a page belongs to. Listen Together counts by being in a room; search, downloads and the full-screen lyrics by being used. */
const PAGES: ReadonlyArray<readonly [RegExp, CountedFeature]> = [
  [/^\/(?:flow|videos)$/, 'flow'],
  [/^\/daily$/, 'puzzle'],
  [/^\/karaoke$/, 'karaoke'],
  [/^\/disco$/, 'disco'],
  [/^\/party\//, 'party'],
  [/^\/drive$/, 'drive'],
  [/^\/radio$/, 'radio'],
  [/^\/lyrics\//, 'lyrics'],
  [/^\/podcasts?(?:\/|$)/, 'podcasts'],
  [/^\/recap(?:\/|$)/, 'recap'],
  [/^\/[up]\//, 'friends'],
];
export const featureOf = (path: string): CountedFeature | null => PAGES.find(([re]) => re.test(path))?.[1] ?? null;

export function markFeature(key: CountedFeature, now = new Date()): void {
  const day = now.toISOString().slice(0, 10);
  const marked = (): string[] => {
    const kept = getLocal<{ day?: string; keys?: string[] } | null>(KEYS.featureMarks, null);
    return kept?.day === day && Array.isArray(kept.keys) ? kept.keys : [];
  };
  if (marked().includes(key)) return;
  void import('./telemetry')
    .then(async (m) => {
      if (await m.trackFeature(key)) setLocal(KEYS.featureMarks, { day, keys: [...marked(), key] });
    })
    .catch(() => undefined);
}

/** Renders nothing: marks the part each opened page belongs to. */
export function FeatureMarks(): null {
  const { pathname } = useLocation();
  useEffect(() => {
    const key = featureOf(pathname);
    if (key) markFeature(key);
  }, [pathname]);
  return null;
}
