import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PAGE_FLAGS } from '@/constants/nav';
import { KEYS } from '@/constants/storage-keys';
import { getLocal, setLocal } from '@/services/storage/local';
import { isNativePlatform } from '@/services/native';
import { deviceId, fnv1a } from '@/utils/deviceId';

/**
 * The owner's feature switches (console › App Settings › Features).
 *
 * Every feature is ON unless it was switched off, so a missing key, a failed
 * fetch or an offline device all behave like the default app. A feature can
 * also go to a share of devices first (`rollout`, percent): this device's
 * place is a hash of its own id and the feature's name, so it never moves,
 * and raising the share only ever adds devices. The answer is kept, so the
 * next start draws the right menus at once.
 */
export type FeatureFlags = Record<string, boolean>;

const URL = `${isNativePlatform() ? 'https://www.vinaxmusic.online' : ''}/api/appconfig?key=flags`;

/** This device's place for a feature, 0 to 99: in when it is under the percent. */
export const placeOf = (device: string, key: string): number => fnv1a(`${device}:flag:${key}`) % 100;

/** The server's answer as plain on / off for one device. */
export function resolveFlags(answer: { flags?: unknown; rollout?: unknown }, device: string): FeatureFlags {
  const out: FeatureFlags = {};
  if (answer.flags && typeof answer.flags === 'object') for (const [k, v] of Object.entries(answer.flags)) if (typeof v === 'boolean') out[k] = v;
  if (answer.rollout && typeof answer.rollout === 'object') for (const [k, v] of Object.entries(answer.rollout)) if (typeof v === 'number') out[k] = placeOf(device, k) < v;
  return out;
}

export function flagOn(flags: FeatureFlags | undefined, key: string): boolean {
  return flags?.[key] !== false;
}

export function useFeatureFlags(): FeatureFlags {
  return (
    useQuery({
      queryKey: ['feature-flags'],
      staleTime: 60_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: true,
      retry: 1,
      initialData: () => getLocal<FeatureFlags>(KEYS.featureFlags, {}),
      initialDataUpdatedAt: 0,
      queryFn: async (): Promise<FeatureFlags> => {
        const r = await fetch(URL);
        if (!r.ok) return getLocal<FeatureFlags>(KEYS.featureFlags, {});
        const flags = resolveFlags((await r.json()) as { flags?: unknown; rollout?: unknown }, deviceId());
        setLocal(KEYS.featureFlags, flags);
        return flags;
      },
    }).data ?? {}
  );
}

/** Is a feature on for this device? */
export const useFeature = (key: string): boolean => flagOn(useFeatureFlags(), key);

/** Is the page at an address on? For menus: `items.filter((i) => pageOn(i.to))`. */
export function usePageOn(): (to: string) => boolean {
  const flags = useFeatureFlags();
  return useCallback((to: string) => !PAGE_FLAGS[to] || flagOn(flags, PAGE_FLAGS[to]), [flags]);
}
