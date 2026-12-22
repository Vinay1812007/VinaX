import { useSyncExternalStore } from 'react';
import { isOnline, subscribeNetwork } from '@/services/network';

export { probeOnline } from '@/services/network';

/** Reactive network status (services/network.ts: one shared, verified answer). */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeNetwork, isOnline, () => true);
}
