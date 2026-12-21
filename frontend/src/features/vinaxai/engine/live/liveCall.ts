/**
 * VinaX AI Live voice — the call as app-wide state, so it keeps going while
 * the listener browses VinaX. The page opens a call here; LiveHost (mounted by AppLayout while a call is
 * open) shows it full screen or as a small bar (`minimized`). This module is
 * tiny on purpose: AppLayout imports it in the first-load bundle; the call
 * itself (ui/voice/LiveHost → LiveView → liveSession) loads only when one opens.
 */
import { create } from 'zustand';
import type { VoiceInfo } from '../types';

/** What a Live voice view is given (the view itself lives in the page's UI). */
export interface LiveViewProps {
  conversationId: string | null;
  /** The message the session's first turn hangs on (the chat's current leaf). */
  parentMessageId: string | null;
  thinking: boolean;
  voice: string;
  /** 'auto' or a Live model id. */
  model: string;
  /** The mic picked in Settings ('' = automatic). */
  micId: string;
  /** The owner allows web search in Live voice. */
  searchAllowed?: boolean;
  /** Start with web search on. */
  search?: boolean;
  /** The models, voices and languages on offer (GET /api/ai/models). */
  voiceInfo?: VoiceInfo;
  /** The typed chat so far, so the call carries on from it. */
  context?: Array<{ role: 'user' | 'assistant'; text: string }>;
  /** The chat is incognito: no memory. */
  incognito?: boolean;
  /** Closed; `savedTo` names the chat the session was saved into, when it was. */
  onClose(savedTo: string | null): void;
  /** In the background: a small bar while the listener browses (LiveHost). */
  minimized?: boolean;
  onMinimize?(): void;
  onExpand?(): void;
}


export type LiveCallProps = Omit<LiveViewProps, 'onClose' | 'minimized' | 'onMinimize' | 'onExpand'>;

interface LiveCallState {
  call: LiveCallProps | null;
  /** A new call remounts the view (a fresh session). */
  key: number;
  minimized: boolean;
  open(props: LiveCallProps): void;
  minimize(): void;
  expand(): void;
  close(): void;
}

export const useLiveCall = create<LiveCallState>((set, get) => ({
  call: null,
  key: 0,
  minimized: false,
  open: (props) => { if (!get().call) set({ call: props, key: get().key + 1, minimized: false }); else set({ minimized: false }); },
  minimize: () => { if (get().call) set({ minimized: true }); },
  expand: () => set({ minimized: false }),
  close: () => set({ call: null, minimized: false }),
}));
