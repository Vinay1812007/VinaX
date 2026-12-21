/**
 * VinaX AI voice — where an open Live voice call lives: mounted by AppLayout
 * while a call is open (engine/live/liveCall.ts), so the call survives moving
 * between pages. When it ends, the chat it was saved into is refreshed; if
 * the person is in VinaX AI, that chat opens; elsewhere they stay where they
 * are (the chat is in their list).
 */
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import '@/styles/pages/vinaxai-voice.css';
import LiveView from './LiveView';
import { useLiveCall } from '../../engine/live/liveCall';
import { CONVERSATIONS_KEY } from '../../engine/api';
import { resetChat } from '../../engine/store';

/** Whether a Live voice call that ended at `pathname` opens its chat (only inside VinaX AI's chat views). */
export const opensChatAt = (pathname: string): boolean => pathname === '/vinaxai' || pathname.startsWith('/vinaxai/c/');

export default function LiveHost(): ReactNode {
  const call = useLiveCall((s) => s.call);
  const key = useLiveCall((s) => s.key);
  const minimized = useLiveCall((s) => s.minimized);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (!call) return null;
  const onClose = (savedTo: string | null) => {
    useLiveCall.getState().close();
    if (!savedTo) return;
    void qc.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    // Reload the chat so the spoken turns show in the thread (not from a cached copy of it).
    qc.removeQueries({ queryKey: ['vinaxai', 'conversation', savedTo] });
    if (opensChatAt(pathname)) {
      resetChat();
      navigate(`/vinaxai/c/${savedTo}`, { replace: pathname === `/vinaxai/c/${savedTo}` });
    }
  };
  return (
    <LiveView
      key={key}
      {...call}
      minimized={minimized}
      onMinimize={() => useLiveCall.getState().minimize()}
      onExpand={() => useLiveCall.getState().expand()}
      onClose={onClose}
    />
  );
}
