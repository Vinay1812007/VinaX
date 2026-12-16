import type { ComponentType } from 'react';
import { useSettingsStore } from '@/store/settingsStore';

/**
 * Now Playing's page module, fetched ahead (2026-12-15 liquid glass): it
 * grows out of the mini player with shared layoutIds, so it must render in
 * the same commit the mini player leaves in. React.lazy suspends on its
 * first render even when the chunk is in, which loses the morph; once the
 * module is here AppLayout renders it straight, with no Suspense.
 */
let page: ComponentType | null = null;
let pending: Promise<ComponentType> | null = null;

export function loadNowPlaying(): Promise<ComponentType> {
  pending ??= import('@/pages/NowPlayingPage').then((m) => (page = m.default));
  // Its default look is a chunk of its own: fetched along, so the player doesn't open on an empty card.
  if (useSettingsStore.getState().dottedPlayer) void import('./DottedPlayer').catch(() => undefined);
  return pending;
}

/** The page component once loaded, else null (render the lazy one). */
export function loadedNowPlaying(): ComponentType | null {
  return page;
}
