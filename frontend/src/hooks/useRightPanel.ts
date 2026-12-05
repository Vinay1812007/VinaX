import { useCallback } from 'react';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useLayoutClass } from './useLayoutClass';

/**
 * The right-hand panel (Now playing / the queue) for the layout class:
 *
 *   compact, medium   never (the full player and its sheets do that job)
 *   expanded          on demand: closed until the listener opens it, for
 *                     this session (the page needs the width more)
 *   large             open by default; closing it is remembered
 *                     (settings: nowPlayingView)
 *
 * `available` is true from expanded up: the player bar shows the panel
 * buttons there.
 */
export function useRightPanel(): { available: boolean; visible: boolean; open: () => void; close: () => void } {
  const layout = useLayoutClass();
  const remembered = useSettingsStore((s) => s.nowPlayingView);
  const sessionOpen = useUiStore((s) => s.panelOpen);
  const available = layout === 'expanded' || layout === 'large';
  const visible = layout === 'large' ? remembered : layout === 'expanded' ? sessionOpen : false;
  const open = useCallback(() => {
    if (layout === 'large') useSettingsStore.getState().setNowPlayingView(true);
    else useUiStore.getState().setPanelOpen(true);
  }, [layout]);
  const close = useCallback(() => {
    if (layout === 'large') useSettingsStore.getState().setNowPlayingView(false);
    else useUiStore.getState().setPanelOpen(false);
  }, [layout]);
  return { available, visible, open, close };
}
