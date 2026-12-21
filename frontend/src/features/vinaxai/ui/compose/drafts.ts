/**
 * VinaX AI — the composer's unsent text, one draft per chat ('new' for a
 * new chat), kept on this device so a reload or a closed tab never loses
 * it. Sending clears it. Only the newest drafts are kept, each capped.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { KEYS } from '@/constants/storage-keys';
import { getLocal, setLocal } from '@/services/storage/local';

/** At most this many chats keep a draft; the oldest goes first. */
export const DRAFTS_MAX = 30;
/** Longer text is cut to this when it is kept (a long paste is a file, not a draft). */
export const DRAFT_CHARS = 20_000;
export const NEW_CHAT_DRAFT = 'new';

type Drafts = Record<string, { text: string; at: number }>;

function all(): Drafts {
  const raw = getLocal<unknown>(KEYS.vxaiDrafts, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Drafts = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const d = v as { text?: unknown; at?: unknown } | null;
    if (d && typeof d.text === 'string' && d.text && typeof d.at === 'number') out[k] = { text: d.text, at: d.at };
  }
  return out;
}

export function loadDraft(key: string): string {
  return all()[key]?.text ?? '';
}

/** Keep `text` as the draft for `key`; empty (or only spaces) removes it. */
export function saveDraft(key: string, text: string, now = Date.now()): void {
  const drafts = all();
  if (!text.trim()) {
    if (!(key in drafts)) return;
    delete drafts[key];
  } else {
    drafts[key] = { text: text.slice(0, DRAFT_CHARS), at: now };
  }
  const kept = Object.entries(drafts).sort((a, b) => b[1].at - a[1].at).slice(0, DRAFTS_MAX);
  setLocal(KEYS.vxaiDrafts, Object.fromEntries(kept));
}

export const clearDraft = (key: string): void => saveDraft(key, '');

type Next = string | ((prev: string) => string);

/**
 * The composer's text for the chat `key`, read from and written to its
 * draft. Writes wait for a pause in typing and are flushed when the chat
 * changes, the view goes away or the page is hidden.
 */
export function useComposerDraft(key: string): [string, (next: Next) => void] {
  const [state, setState] = useState(() => ({ key, text: loadDraft(key) }));
  let current = state;
  if (state.key !== key) {
    // Another chat: its own draft, read during render so the box never shows the old one.
    current = { key, text: loadDraft(key) };
    setState(current);
  }
  const pending = useRef<{ key: string; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (p) saveDraft(p.key, p.text);
  }, []);
  useEffect(() => {
    if (pending.current && pending.current.key !== state.key) flush();
    pending.current = state;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 300);
  }, [state, flush]);
  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush]);
  const set = useCallback((next: Next) => setState((s) => ({ ...s, text: typeof next === 'function' ? next(s.text) : next })), []);
  return [current.text, set];
}

