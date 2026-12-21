/**
 * VinaX AI — the open conversation as a message tree, and the one reducer
 * every change goes through: the listener's own actions (send, retry, stop)
 * and each event of the reply stream. Pure, so it is tested directly
 * (chatState.test.ts); the Zustand store in store.ts only holds it.
 */
import type { ChatMessage, FileRef, Marker, MessageFeedback, ServerConversation, ServerMessage, StreamEvent } from './types';

/** The text with grounding's markers written in as [n] (they arrive after the text). */
export function applyMarkers(text: string, markers: Marker[]): string {
  let out = '';
  let last = 0;
  for (const m of [...markers].filter((x) => x.at >= 0 && x.at <= text.length).sort((a, b) => a.at - b.at)) {
    out += text.slice(last, m.at) + m.ns.map((n) => `[${n}]`).join('');
    last = m.at;
  }
  return out + text.slice(last);
}

/** Ids for the two messages that exist only here until the stream's meta event names them. */
export const LOCAL_USER = 'local-user';
export const LOCAL_REPLY = 'local-reply';

export interface ChatState {
  conversationId: string | null;
  title: string | null;
  /** The project the chat is in (or a new chat starts in). */
  projectId: string | null;
  messages: Record<string, ChatMessage>;
  /** The branch on screen ends here. */
  leafId: string | null;
  streaming: boolean;
  /** The assistant message being written. */
  replyId: string | null;
  thinkingStartedAt: number | null;
  /** A failure before any reply started (unavailable, signed out, offline…). */
  notice: { code: string; message: string } | null;
  /** Counts finished replies; the live region announces on each change. */
  finished: number;
  /** While a cut-off reply is being continued: what it looked like before, to restore if the request is refused. */
  resume: { id: string; text: string; stopReason: ChatMessage['stopReason']; error: ChatMessage['error'] } | null;
  /** An incognito chat: it never reads or adds to VinaX AI's memory (chosen before the first message). */
  incognito: boolean;
  /** The + menu's Research switch for this chat: on, messages ask for several searches and a report. */
  research: boolean;
  /** The reply style picked for this chat in the + menu; null = the account's saved style. */
  style: ChatStyle | null;
  /** The open chat is starred (from the loaded conversation; the chat menu changes it). */
  starred: boolean;
}

/** A style picked for one chat: a built-in one by id, or one of the account's own styles. */
export type ChatStyle = { kind: 'builtin'; id: string } | { kind: 'custom'; id: string; name: string; text: string };

export type ChatAction =
  | { type: 'reset' }
  | { type: 'load'; conversation: ServerConversation; messages: ServerMessage[] }
  | { type: 'send'; text: string; parentId: string | null; now: string; files?: FileRef[]; projectId?: string | null; image?: boolean }
  /** Create image answered: the saved question and reply take the place of the local pair. */
  | { type: 'image-done'; conversation: ServerConversation; user: ServerMessage; reply: ServerMessage }
  | { type: 'retry'; userId: string; now: string }
  | { type: 'continue'; messageId: string }
  | { type: 'select-leaf'; leafId: string }
  | { type: 'stream'; ev: StreamEvent; now: number }
  | { type: 'stopped' }
  | { type: 'fail'; code: string; message: string }
  | { type: 'dismiss' }
  | { type: 'project'; projectId: string | null }
  | { type: 'incognito'; on: boolean }
  | { type: 'research'; on: boolean }
  | { type: 'style'; style: ChatStyle | null }
  | { type: 'starred'; id: string; starred: boolean }
  /** The listener rated a reply (or took the rating back). */
  | { type: 'feedback'; messageId: string; feedback: MessageFeedback | null };

export const initialChat = (): ChatState => ({
  conversationId: null, title: null, projectId: null, messages: {}, leafId: null, streaming: false, replyId: null, thinkingStartedAt: null, notice: null, finished: 0, resume: null, incognito: false, research: false, style: null, starred: false,
});

const blank = (id: string, parentId: string | null, role: 'user' | 'assistant', text: string, now: string): ChatMessage => ({
  id, parentId, role, text, thinking: '', thinkingMs: null, model: null, stopReason: null, error: null, createdAt: now, local: true,
});

/** The branch root → leaf. */
export function pathTo(messages: Record<string, ChatMessage>, leafId: string | null): ChatMessage[] {
  const out: ChatMessage[] = [];
  const seen = new Set<string>();
  let cur = leafId ? messages[leafId] : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.push(cur);
    cur = cur.parentId ? messages[cur.parentId] : undefined;
  }
  return out.reverse();
}

/** The newest message with no children. */
export function latestLeaf(messages: Record<string, ChatMessage>): string | null {
  const parents = new Set(Object.values(messages).map((m) => m.parentId));
  let best: ChatMessage | null = null;
  for (const m of Object.values(messages)) if (!parents.has(m.id) && (!best || m.createdAt >= best.createdAt)) best = m;
  return best?.id ?? null;
}

/** The messages that share this one's parent and role, oldest first (edits and retries make siblings). */
export function siblingsOf(messages: Record<string, ChatMessage>, m: ChatMessage): ChatMessage[] {
  return Object.values(messages)
    .filter((x) => x.parentId === m.parentId && x.role === m.role)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
}

/** The leaf a branch opens on: from `id`, follow the newest child down. */
export function leafUnder(messages: Record<string, ChatMessage>, id: string): string {
  const children = new Map<string, ChatMessage[]>();
  for (const m of Object.values(messages)) if (m.parentId) children.set(m.parentId, [...(children.get(m.parentId) ?? []), m]);
  let cur = id;
  const seen = new Set<string>();
  while (!seen.has(cur)) {
    seen.add(cur);
    const kids = children.get(cur);
    if (!kids?.length) break;
    cur = kids.reduce((a, b) => (b.createdAt >= a.createdAt ? b : a)).id;
  }
  return cur;
}

/** Where a new message should hang: after the leaf, skipping a failed reply that was never saved. */
export function parentForNext(state: ChatState): string | null {
  const leaf = state.leafId ? state.messages[state.leafId] : null;
  if (leaf?.local && leaf.role === 'assistant') return leaf.parentId;
  return leaf?.id ?? null;
}

/**
 * The question at the end of the branch on screen that has no answer (its
 * reply failed and was never saved), or null.
 */
export function unansweredQuestion(state: ChatState): ChatMessage | null {
  const leaf = state.leafId ? state.messages[state.leafId] : null;
  if (!leaf) return null;
  const q = leaf.role === 'assistant' && leaf.local && !leaf.text.trim() ? state.messages[leaf.parentId ?? ''] : leaf;
  return q && q.role === 'user' && !q.local ? q : null;
}

/** One saved message as the page holds it. */
export function fromServer(m: ServerMessage): ChatMessage {
  return {
    id: m.id, parentId: m.parentId, role: m.role,
    text: m.content.filter((p) => p.type === 'text').map((p) => p.text ?? '').join('\n\n'),
    files: m.content
      .filter((p) => p.type === 'attachment' && typeof p.id === 'string')
      .map((p) => ({ id: p.id!, name: p.name ?? 'file', kind: p.kind ?? 'text', mime: p.mime ?? '', size: p.size ?? 0, ...(p.pages ? { pages: p.pages } : {}) })),
    thinking: m.thinking ?? '', thinkingMs: m.thinkingMs, model: m.model, stopReason: m.stopReason, error: null, createdAt: m.createdAt,
    sources: m.sources && Array.isArray(m.sources.items) ? m.sources : null,
    ...(Array.isArray(m.tools) && m.tools.length ? { tools: m.tools } : {}),
    ...(m.feedback && (m.feedback.rating === 'up' || m.feedback.rating === 'down') ? { feedback: m.feedback } : {}),
  };
}

/** A reply made by Create image: a picture and no model text worth copying or retrying. */
export const isImageReply = (m: Pick<ChatMessage, 'role' | 'files' | 'imaging'>): boolean =>
  m.role === 'assistant' && (!!m.imaging || (!!m.files?.length && m.files.every((f) => f.kind === 'image')));

function rename(messages: Record<string, ChatMessage>, from: string, to: string): Record<string, ChatMessage> {
  if (from === to || !messages[from]) return messages;
  const out: Record<string, ChatMessage> = {};
  for (const [id, m] of Object.entries(messages)) {
    const next = m.parentId === from ? { ...m, parentId: to } : m;
    if (id === from) out[to] = { ...next, id: to, local: false };
    else out[id] = next;
  }
  return out;
}

function without(messages: Record<string, ChatMessage>, drop: (m: ChatMessage) => boolean): Record<string, ChatMessage> {
  const out: Record<string, ChatMessage> = {};
  for (const [id, m] of Object.entries(messages)) if (!drop(m)) out[id] = m;
  return out;
}

const dropFailedLocals = (messages: Record<string, ChatMessage>) => without(messages, (m) => !!m.local && m.role === 'assistant' && !m.text);

function patchReply(state: ChatState, fn: (m: ChatMessage) => Partial<ChatMessage>): ChatState {
  const id = state.replyId;
  const m = id ? state.messages[id] : undefined;
  if (!id || !m) return state;
  return { ...state, messages: { ...state.messages, [id]: { ...m, ...fn(m) } } };
}

/** The reply ended: tidy up a reply that never got any text. */
function finish(state: ChatState): ChatState {
  const reply = state.replyId ? state.messages[state.replyId] : undefined;
  const next: ChatState = { ...state, streaming: false, thinkingStartedAt: null, finished: state.finished + 1, resume: null };
  // A Continue that added nothing (stopped at once) leaves the reply as it was.
  const r = state.resume;
  if (r && reply && reply.id === r.id && reply.text === r.text && !reply.error) {
    return { ...next, messages: { ...state.messages, [r.id]: { ...reply, stopReason: r.stopReason, error: r.error } } };
  }
  if (reply && !reply.text.trim() && !reply.error) {
    if (reply.stopReason === 'aborted' || reply.stopReason === null) {
      // Stopped before anything arrived: nothing to keep.
      return { ...next, messages: without(state.messages, (m) => m.id === reply.id), leafId: reply.parentId, replyId: null };
    }
    return { ...next, messages: { ...state.messages, [reply.id]: { ...reply, local: true, error: { code: 'empty_reply', message: 'VinaX AI didn’t send an answer.', retryable: true } } } };
  }
  return next;
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'reset':
      return initialChat();

    case 'dismiss':
      return { ...state, notice: null };

    case 'project':
      return { ...state, projectId: action.projectId };
    case 'incognito':
      // Only a chat that has not started yet can change.
      if (state.conversationId || state.streaming || Object.keys(state.messages).length) return state;
      return { ...state, incognito: action.on };
    case 'research':
      return { ...state, research: action.on };
    case 'style':
      return { ...state, style: action.style };
    case 'starred':
      return state.conversationId === action.id ? { ...state, starred: action.starred } : state;

    case 'load': {
      const messages: Record<string, ChatMessage> = {};
      for (const m of action.messages) messages[m.id] = fromServer(m);
      const leaf = action.conversation.activeLeafId && messages[action.conversation.activeLeafId] ? action.conversation.activeLeafId : latestLeaf(messages);
      return { ...initialChat(), conversationId: action.conversation.id, title: action.conversation.title, projectId: action.conversation.projectId ?? null, messages, leafId: leaf, finished: state.finished, incognito: action.conversation.incognito === true, starred: action.conversation.starred === true };
    }

    case 'send': {
      if (state.streaming) return state;
      const base = dropFailedLocals(state.messages);
      const user = { ...blank(LOCAL_USER, action.parentId, 'user', action.text, action.now), ...(action.files?.length ? { files: action.files } : {}) };
      const reply = { ...blank(LOCAL_REPLY, LOCAL_USER, 'assistant', '', action.now), ...(action.image ? { imaging: true } : {}) };
      const projectId = state.conversationId ? state.projectId : action.projectId ?? null;
      return { ...state, notice: null, projectId, messages: { ...base, [LOCAL_USER]: user, [LOCAL_REPLY]: reply }, leafId: LOCAL_REPLY, replyId: LOCAL_REPLY, streaming: true, thinkingStartedAt: null };
    }

    case 'image-done': {
      if (!state.streaming || state.replyId !== LOCAL_REPLY) return state;
      const base = without(state.messages, (m) => m.id === LOCAL_USER || m.id === LOCAL_REPLY);
      const user = fromServer(action.user);
      const reply = fromServer(action.reply);
      const c = action.conversation;
      return {
        ...state, conversationId: c.id, title: state.title ?? c.title, projectId: c.projectId ?? state.projectId,
        messages: { ...base, [user.id]: user, [reply.id]: reply }, leafId: reply.id, replyId: null, streaming: false, thinkingStartedAt: null, finished: state.finished + 1,
      };
    }

    case 'retry': {
      if (state.streaming || !state.messages[action.userId]) return state;
      const base = without(state.messages, (m) => !!m.local && m.role === 'assistant' && m.parentId === action.userId);
      const reply = blank(LOCAL_REPLY, action.userId, 'assistant', '', action.now);
      return { ...state, notice: null, messages: { ...base, [LOCAL_REPLY]: reply }, leafId: LOCAL_REPLY, replyId: LOCAL_REPLY, streaming: true, thinkingStartedAt: null };
    }

    case 'continue': {
      const m = state.messages[action.messageId];
      if (state.streaming || !m || m.role !== 'assistant') return state;
      return {
        ...state, notice: null, streaming: true, replyId: m.id, leafId: leafUnder(state.messages, m.id) === m.id ? m.id : state.leafId, thinkingStartedAt: null,
        resume: { id: m.id, text: m.text, stopReason: m.stopReason, error: m.error },
        messages: { ...state.messages, [m.id]: { ...m, stopReason: null, error: null } },
      };
    }

    case 'select-leaf':
      if (state.streaming || !state.messages[action.leafId]) return state;
      return { ...state, leafId: action.leafId };

    case 'feedback': {
      const m = state.messages[action.messageId];
      if (!m || m.role !== 'assistant') return state;
      return { ...state, messages: { ...state.messages, [m.id]: { ...m, feedback: action.feedback } } };
    }

    case 'stopped': {
      if (!state.streaming) return state;
      // Stopped before the server named the messages: as if it was never sent
      // (the page puts the text back in the composer).
      if (state.replyId === LOCAL_REPLY) {
        const user = state.messages[LOCAL_USER];
        const leaf = user ? user.parentId : state.messages[LOCAL_REPLY]?.parentId ?? null;
        const messages = without(state.messages, (m) => m.id === LOCAL_USER || m.id === LOCAL_REPLY);
        return { ...state, messages, leafId: leaf && messages[leaf] ? leaf : null, streaming: false, replyId: null, thinkingStartedAt: null };
      }
      return finish(patchReply(state, (m) => ({ stopReason: m.stopReason ?? 'aborted' })));
    }

    case 'fail': {
      // A refused Continue: the reply goes back to how it was.
      if (state.resume && state.messages[state.resume.id]) {
        const r = state.resume;
        return { ...state, messages: { ...state.messages, [r.id]: { ...state.messages[r.id], stopReason: r.stopReason, error: r.error } }, streaming: false, replyId: null, resume: null, thinkingStartedAt: null, notice: { code: action.code, message: action.message } };
      }
      // The request failed before the stream began: undo the optimistic messages.
      const user = state.messages[LOCAL_USER];
      const reply = state.replyId ? state.messages[state.replyId] : undefined;
      const leaf = user ? user.parentId : reply?.parentId ?? state.leafId;
      const messages = without(state.messages, (m) => m.id === LOCAL_USER || m.id === LOCAL_REPLY);
      return { ...state, messages, leafId: leaf && messages[leaf] ? leaf : null, streaming: false, replyId: null, thinkingStartedAt: null, notice: { code: action.code, message: action.message } };
    }

    case 'stream': {
      const ev = action.ev;
      switch (ev.event) {
        case 'meta': {
          const { conversationId, userMessageId, assistantMessageId, model, thinking: level, route, connectors } = ev.data;
          const routing = level || route || connectors ? { ...(level ? { thinking: level } : {}), ...(route ? { route } : {}), ...(connectors?.length ? { connectors } : {}) } : undefined;
          let messages = rename(state.messages, LOCAL_USER, userMessageId);
          let replyId = state.replyId;
          if (replyId === LOCAL_REPLY) {
            messages = rename(messages, LOCAL_REPLY, assistantMessageId);
            replyId = assistantMessageId;
            messages[replyId] = { ...messages[replyId], local: true };
          }
          let thinkingStartedAt = state.thinkingStartedAt;
          const reply = replyId ? messages[replyId] : undefined;
          if (reply) {
            // A failover changed the model: what the first one was thinking no longer applies.
            const switched = !!reply.model && reply.model.id !== model.id;
            if (switched) thinkingStartedAt = null;
            messages = { ...messages, [reply.id]: { ...reply, model, ...(routing ? { routing } : {}), ...(switched ? { thinking: '', thinkingMs: null } : {}) } };
          }
          return { ...state, conversationId, messages, replyId, leafId: state.leafId === LOCAL_REPLY ? replyId : state.leafId, thinkingStartedAt };
        }
        case 'title':
          return { ...state, title: ev.data.title };
        case 'thinking': {
          const s = patchReply(state, (m) => ({ thinking: m.thinking + ev.data.delta }));
          return { ...s, thinkingStartedAt: state.thinkingStartedAt ?? action.now };
        }
        case 'text':
          return patchReply(state, (m) => ({
            text: m.text + ev.data.delta,
            thinkingMs: m.thinkingMs ?? (state.thinkingStartedAt != null ? action.now - state.thinkingStartedAt : null),
          }));
        case 'status':
          return patchReply(state, () => ({ status: ev.data }));
        case 'progress':
          return patchReply(state, () => ({ progress: ev.data }));
        case 'note':
          return patchReply(state, () => ({ status: { step: 'note', message: ev.data.message } }));
        case 'tool': {
          // `calling` adds the row; `done` / `error` fills it in.
          const call = ev.data;
          return patchReply(state, (m) => {
            const list = m.tools ?? [];
            const i = list.findIndex((c) => c.id === call.id);
            return { tools: i >= 0 ? list.map((c, j) => (j === i ? { ...c, ...call } : c)) : [...list, call] };
          });
        }
        case 'action':
          // Run by the store (music tools), not kept.
          return state;
        case 'sources': {
          const { markers, ...sources } = ev.data;
          return patchReply(state, (m) => ({ sources, ...(markers?.length ? { text: applyMarkers(m.text, markers) } : {}) }));
        }
        case 'error':
          return patchReply(state, () => ({ error: ev.data }));
        case 'done': {
          const s = patchReply(state, (m) => ({ stopReason: ev.data.stopReason, local: m.local && !m.text.trim(), status: null }));
          return finish(s);
        }
        default:
          return state;
      }
    }
  }
}
