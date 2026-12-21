/**
 * VinaX AI voice — start a Live voice call from the chat on screen. The call
 * is app-wide (engine/live/liveCall.ts): it carries on while the person
 * browses VinaX, and LiveHost (mounted by AppLayout) shows it. A reply being
 * written stops, and any reading aloud stops, so only one voice talks.
 */
import { pathTo } from '../../engine/chatState';
import { chatContext } from '../../engine/live/liveOptions';
import { useLiveCall } from '../../engine/live/liveCall';
import { usePrefs } from '../../engine/prefs';
import { stopReading } from '../../engine/readAloud';
import { stopReply, useChatStore } from '../../engine/store';
import type { VoiceInfo } from '../../engine/types';

export function openLiveCall(voice: VoiceInfo | undefined): void {
  stopReading();
  const chat = useChatStore.getState();
  if (chat.streaming) stopReply();
  const prefs = usePrefs.getState();
  const searchAllowed = !!voice?.liveSearch;
  useLiveCall.getState().open({
    conversationId: chat.conversationId,
    parentMessageId: chat.leafId,
    thinking: prefs.thinking === 'extended' || prefs.thinking === 'max',
    voice: prefs.liveVoice,
    model: prefs.liveModel,
    micId: prefs.micId,
    searchAllowed,
    search: searchAllowed && prefs.liveSearch,
    voiceInfo: voice,
    context: chatContext(pathTo(chat.messages, chat.leafId)),
    incognito: chat.incognito,
  });
}
