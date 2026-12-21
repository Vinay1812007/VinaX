/**
 * VinaX AI — managing a chat: the title menu above a conversation (in the
 * phone's header on a phone) and the ⋯ menu on each chat in the sidebar
 * and on the Chats page. Rename, star, share, move to a project, delete.
 * The rename and delete dialogs live in one host (ChatDialogs) outside the
 * sidebar, so a row in the phone's drawer can close the drawer first.
 */
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { ChevronDownIcon, DotsIcon, DownloadIcon, FolderIcon, ShareIcon, StarIcon, TrashIcon, WriteIcon } from '../aiIcons';
import { useT } from '@/i18n';
import { CONVERSATIONS_KEY, deleteConversation, deleteConversations, GALLERY_KEY, patchConversation } from '../../engine/api';
import { resetChat, useChatStore } from '../../engine/store';
import type { ConversationSummary } from '../../engine/types';
import { clearDraft } from './drafts';
import { ConfirmDialog, Dialog } from '../Dialog';
import { Menu, type MenuEntry } from './Menu';

/** The longest title the server keeps. */
export const TITLE_MAX = 120;
/** The server deletes at most this many chats per request. */
const DELETE_BATCH = 100;

export interface ChatRef { id: string; title: string | null; starred: boolean }

type Lists = { items: ConversationSummary[]; nextCursor: string | null };

/** Every cached chat list gets the change at once; then they are read again. */
function patchLists(qc: QueryClient, fn: (items: ConversationSummary[]) => ConversationSummary[]): void {
  qc.setQueriesData<Lists>({ queryKey: CONVERSATIONS_KEY }, (d) => (d && Array.isArray(d.items) ? { ...d, items: fn(d.items) } : d));
}
const refresh = (qc: QueryClient): void => { void qc.invalidateQueries({ queryKey: CONVERSATIONS_KEY }).catch(() => undefined); };

/** The open chat's title follows a rename (the same change a title event makes). */
function retitleOpen(id: string, title: string): void {
  const s = useChatStore.getState();
  if (s.conversationId === id) s.dispatch({ type: 'stream', ev: { event: 'title', data: { title } }, now: Date.now() });
}

export function useChatActions() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return {
    async rename(id: string, title: string): Promise<void> {
      const clean = title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
      if (!clean) return;
      await patchConversation(id, { title: clean });
      patchLists(qc, (items) => items.map((c) => (c.id === id ? { ...c, title: clean } : c)));
      retitleOpen(id, clean);
      refresh(qc);
    },
    async star(id: string, starred: boolean): Promise<void> {
      const dispatch = useChatStore.getState().dispatch;
      patchLists(qc, (items) => items.map((c) => (c.id === id ? { ...c, starred } : c)));
      dispatch({ type: 'starred', id, starred });
      try { await patchConversation(id, { starred }); } catch (e) { dispatch({ type: 'starred', id, starred: !starred }); throw e; } finally { refresh(qc); }
    },
    async remove(ids: string[]): Promise<void> {
      if (!ids.length) return;
      if (ids.length === 1) await deleteConversation(ids[0]);
      else for (let i = 0; i < ids.length; i += DELETE_BATCH) await deleteConversations({ ids: ids.slice(i, i + DELETE_BATCH) });
      const gone = new Set(ids);
      ids.forEach(clearDraft);
      patchLists(qc, (items) => items.filter((c) => !gone.has(c.id)));
      refresh(qc);
      // Their artifacts leave the gallery too.
      void qc.invalidateQueries({ queryKey: GALLERY_KEY }).catch(() => undefined);
      const open = useChatStore.getState().conversationId;
      if (open && gone.has(open)) {
        resetChat();
        if (window.location.pathname.startsWith('/vinaxai/c/')) navigate('/vinaxai', { replace: true });
      }
    },
  };
}

// ---- the rename / delete dialogs ----------------------------------------

type Open = { kind: 'rename' | 'delete'; chat: ChatRef } | null;
const useDialogs = create<{ open: Open }>(() => ({ open: null }));
export const openChatDialog = (kind: 'rename' | 'delete', chat: ChatRef): void => useDialogs.setState({ open: { kind, chat } });
const closeDialogs = (): void => useDialogs.setState({ open: null });

function RenameDialog({ chat }: { chat: ChatRef }): ReactNode {
  const t = useT();
  const actions = useChatActions();
  const [value, setValue] = useState(chat.title ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const clean = value.trim();
    if (!clean || busy) return;
    if (clean === (chat.title ?? '')) { closeDialogs(); return; }
    setBusy(true);
    setError(null);
    try { await actions.rename(chat.id, clean); closeDialogs(); } catch { setError(t('That didn’t work. Try again.')); setBusy(false); }
  };
  return (
    <Dialog title={t('Rename chat')} onClose={closeDialogs}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="axc-field">
          <span className="sr-only">{t('Chat name')}</span>
          <input
            className="axc-input" value={value} maxLength={TITLE_MAX} onChange={(e) => setValue(e.target.value)}
            onFocus={(e) => e.currentTarget.select()} aria-invalid={!value.trim() || undefined}
          />
        </label>
        {error && <p className="ax-dialog-error" role="alert">{error}</p>}
        <div className="ax-dialog-actions">
          <button type="button" className="ax-chip" onClick={closeDialogs}>{t('Cancel')}</button>
          <button type="submit" className="ax-chip is-primary" disabled={busy || !value.trim()}>{t('Save')}</button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ chat }: { chat: ChatRef }): ReactNode {
  const t = useT();
  const actions = useChatActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      title={t('Delete this chat?')}
      body={chat.title ? t('“{title}” and its files will be deleted for good.', { title: chat.title }) : t('This chat and its files will be deleted for good.')}
      confirm={t('Delete')} busy={busy} error={error} onClose={closeDialogs}
      onConfirm={() => {
        setBusy(true);
        setError(null);
        actions.remove([chat.id]).then(closeDialogs, () => { setError(t('That didn’t work. Try again.')); setBusy(false); });
      }}
    />
  );
}

/** The one place the chat dialogs open (AiApp renders it once). */
export function ChatDialogs(): ReactNode {
  const open = useDialogs((s) => s.open);
  if (!open) return null;
  return open.kind === 'rename' ? <RenameDialog key={open.chat.id} chat={open.chat} /> : <DeleteDialog key={open.chat.id} chat={open.chat} />;
}

// ---- menus --------------------------------------------------------------

interface Extra {
  onShare?: (id: string) => void;
  onMoveToProject?: (id: string) => void;
  onDownload?: (id: string) => void;
  /** Runs before a dialog opens (the phone's drawer closes). */
  onPick?: () => void;
}

function entriesFor(chat: ChatRef, t: (k: string) => string, star: (on: boolean) => void, x: Extra): MenuEntry[] {
  const pick = (fn: () => void) => () => { x.onPick?.(); fn(); };
  const out: MenuEntry[] = [
    { kind: 'item', id: 'rename', label: t('Rename'), icon: <WriteIcon className="ax-ico-sm" />, onSelect: pick(() => openChatDialog('rename', chat)) },
    { kind: 'item', id: 'star', label: chat.starred ? t('Unstar') : t('Star'), icon: <StarIcon className="ax-ico-sm" filled={chat.starred} />, onSelect: () => star(!chat.starred) },
  ];
  if (x.onShare) out.push({ kind: 'item', id: 'share', label: t('Share'), icon: <ShareIcon className="ax-ico-sm" />, onSelect: pick(() => x.onShare!(chat.id)) });
  if (x.onMoveToProject) out.push({ kind: 'item', id: 'move', label: t('Move to project'), icon: <FolderIcon className="ax-ico-sm" />, onSelect: pick(() => x.onMoveToProject!(chat.id)) });
  if (x.onDownload) out.push({ kind: 'item', id: 'download', label: t('Download as Markdown'), icon: <DownloadIcon className="ax-ico-sm" />, onSelect: pick(() => x.onDownload!(chat.id)) });
  out.push({ kind: 'sep', id: 'sep' }, { kind: 'item', id: 'delete', label: t('Delete'), danger: true, icon: <TrashIcon className="ax-ico-sm" />, onSelect: pick(() => openChatDialog('delete', chat)) });
  return out;
}

/** Whether the open chat is starred: from the conversation as it was loaded, then each Star / Unstar. */
const useStarred = (id: string): boolean => useChatStore((s) => s.conversationId === id && s.starred);

/** The conversation's title as a menu button (above the thread, or in the phone's header). */
export function ChatTitleMenu({ id, title, phone = false, ...extra }: { id: string; title: string | null; phone?: boolean } & Extra): ReactNode {
  const t = useT();
  const actions = useChatActions();
  const starred = useStarred(id);
  const chat: ChatRef = { id, title, starred };
  const shown = title || t('New chat');
  return (
    <Menu
      label={t('Chat options')}
      placement="bottom"
      className={phone ? 'axc-title-anchor is-phone' : 'axc-title-anchor'}
      entries={() => entriesFor(chat, t, (on) => void actions.star(id, on).catch(() => undefined), extra)}
      trigger={(p) => (
        <button type="button" {...p} className="axc-title-btn">
          {starred && <StarIcon className="ax-ico-xs axc-title-star" filled />}
          <span className="axc-title-text">{shown}</span>
          <span className="sr-only">{t('Chat options')}</span>
          <ChevronDownIcon className="ax-ico-sm" />
        </button>
      )}
    />
  );
}

/** The ⋯ menu on one chat in a list. */
export function ChatRowMenu({ chat, ...extra }: { chat: ChatRef } & Extra): ReactNode {
  const t = useT();
  const actions = useChatActions();
  return (
    <Menu
      label={t('Options for {title}', { title: chat.title || t('New chat') })}
      placement="bottom"
      align="end"
      className="axc-row-anchor"
      entries={() => entriesFor(chat, t, (on) => void actions.star(chat.id, on).catch(() => undefined), extra)}
      trigger={(p) => (
        <button type="button" {...p} className="ax-icon-btn axc-row-more" aria-label={t('Options for {title}', { title: chat.title || t('New chat') })}>
          <DotsIcon className="ax-ico-sm" />
        </button>
      )}
    />
  );
}
