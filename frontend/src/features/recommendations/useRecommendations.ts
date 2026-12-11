import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { buildRecommendations } from '@/services/recommendation/engine';
import type { Mix, RecommendationContext } from '@/services/recommendation/types';
import { armLifts } from '@/services/recommendation/arms';
import { walkRng } from '@/services/recommendation/walk';
import { useDiscoveryStore } from '@/store/discoveryStore';
import { useSettingsStore } from '@/store/settingsStore';
import { getRecommendationContext } from '@/services/recommendation/context';
import { HOME_TTL_MS, homeGeneration, tasteStamp, useHomeGeneration } from '@/features/home/homeRefresh';
import { withYourWeek } from '@/features/weekly/useWeeklyMix';

// Fresh each app load → shelves rotate between sessions instead of being identical.
export { getRecommendationContext } from '@/services/recommendation/context';

/**
 * All personalized shelves — computed locally (services/recommendation/engine).
 *
 * 9.0.0 — built once per Home generation and taste stamp
 * (features/home/homeRefresh.ts). v7.0.0 froze the raw profile stamp per
 * mount, which stopped shelves jumping while Home was open but rebuilt the
 * whole pipeline on every return to Home after
 * a single play. Now:
 *   - the taste stamp is coarse (five plays, a like or dislike, a skip
 *     streak, a "Less like this") and read once per visit;
 *   - the hour is the hour the generation started, so crossing an hour while
 *     browsing changes nothing;
 *   - a return inside the half hour with the same stamp is a cache hit;
 *   - pinned / muted languages, intensity, the discovery mode and a new
 *     discovery round rebuild at once, with the previous mixes on screen.
 */
/** How freely Home's ranking is sampled (see `sampleScores` in services/recommendation/scoring.ts): a little less than Autoplay's. */
export const HOME_TEMPERATURE = 0.04;

/**
 * 1.27 — the context one Home generation is built from. Each generation
 * walks the catalogue a different way (its own salt: the taste walk's draws,
 * the search pages, the sampled order), reads what earlier builds and
 * Autoplay plans of this session found, and uses this listener's per-source
 * record. Before, the salt was fixed for the whole session, so a refresh
 * re-ranked the same pool: the mixes changed their order, not their songs.
 */
export function homeContext(gen: number): RecommendationContext {
  const base = getRecommendationContext();
  const salt = base.salt + gen * 104_729;
  return { ...base, salt, walk: true, temperature: HOME_TEMPERATURE, armLift: armLifts(walkRng(salt)) };
}

export function useRecommendations() {
  const round = useDiscoveryStore((s) => s.round);
  const pinned = useSettingsStore((s) => s.pinnedLanguages);
  const muted = useSettingsStore((s) => s.mutedLanguages);
  const intensity = useSettingsStore((s) => s.recommendationIntensity);
  const mode = useSettingsStore((s) => s.discoveryMode);
  const gen = useHomeGeneration();
  const [stamp] = useState(tasteStamp);
  const hour = new Date(homeGeneration().startedAt).getHours();
  return useQuery<Mix[]>({
    queryKey: ['mixes', gen, stamp, hour, pinned, muted, intensity, mode, round],
    // "New to you this week" is Your Week once the week is built (features/weekly).
    queryFn: () => buildRecommendations(homeContext(gen)).then((mixes) => withYourWeek(mixes)),
    staleTime: HOME_TTL_MS,
    gcTime: 2 * HOME_TTL_MS,
    placeholderData: keepPreviousData,
  });
}
