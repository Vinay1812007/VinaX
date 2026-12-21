/**
 * VinaX AI artifacts — which artifact the panel shows (README.md (VinaX AI)
 * "Artifacts"). One panel per page: an artifact id, the version (the reply
 * that wrote it; null = the newest) and the tab. While a reply writes an
 * artifact the panel follows that reply (`follow`), then shows the preview
 * once it is done. The panel's width on wide screens stays on this device.
 */
import { create } from 'zustand';
import { hasPreview, type Artifact } from '../../engine/artifacts';

export type PanelTab = 'preview' | 'code';

export interface PanelState {
  open: { id: string; messageId: string | null } | null;
  tab: PanelTab;
  /** The reply the panel is following while it is written. */
  follow: string | null;
  show(id: string, messageId: string | null, opts?: { tab?: PanelTab; follow?: string | null }): void;
  setTab(tab: PanelTab): void;
  close(): void;
}

export const usePanel = create<PanelState>()((set) => ({
  open: null,
  tab: 'preview',
  follow: null,
  show: (id, messageId, opts = {}) => set({ open: { id, messageId }, tab: opts.tab ?? 'preview', follow: opts.follow ?? null }),
  setTab: (tab) => set({ tab }),
  close: () => set({ open: null, follow: null }),
}));

/** The tab an artifact opens on: Preview when it has one and is finished, else Code. */
export const firstTab = (a: Pick<Artifact, 'type' | 'incomplete'>): PanelTab => (hasPreview(a.type) && !a.incomplete ? 'preview' : 'code');

/** Which version of `versions` the panel shows: the one `messageId` wrote, else the newest. */
export function pickVersion<T extends { messageId: string }>(versions: readonly T[], messageId: string | null): number {
  if (!versions.length) return -1;
  const at = messageId ? versions.findIndex((v) => v.messageId === messageId) : -1;
  return at >= 0 ? at : versions.length - 1;
}

// ------------------------------------------------------------ the width

const WIDTH_KEY = 'vinax.ai-artifact-width';
export const MIN_WIDTH = 360;
/** The chat keeps at least this much beside the panel. */
export const CHAT_MIN = 380;

/** The panel's width clamped to what fits beside a chat in `space` pixels. */
export const clampWidth = (w: number, space: number): number => Math.round(Math.max(MIN_WIDTH, Math.min(w, space - CHAT_MIN)));

export function savedWidth(space: number): number {
  let w = NaN;
  try { w = Number(localStorage.getItem(WIDTH_KEY)); } catch { /* storage blocked */ }
  return clampWidth(Number.isFinite(w) && w > 0 ? w : space * 0.48, space);
}

export function saveWidth(w: number): void {
  try { localStorage.setItem(WIDTH_KEY, String(Math.round(w))); } catch { /* storage blocked */ }
}
