/**
 * VinaX AI — the page (README.md (VinaX AI) "The page"): the shell around
 * whichever view the address names, and the states it can be in before any
 * of them (loading, offline, unavailable, switched off).
 *
 *   /vinaxai                   a new chat
 *   /vinaxai/c/:id             a chat
 *   /vinaxai/chats             every chat, with search
 *   /vinaxai/tasks             scheduled tasks
 *   /vinaxai/projects, /project/:projectId, /artifacts, /settings/:section
 */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AiSparkIcon, LearnIcon, MenuIcon, NewChatIcon, CodeIcon, SongIcon, WriteIcon } from './aiIcons';
import { useAccount } from '@/components/useAccount';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useT } from '@/i18n';
import { AiError, getConversation, getModels, listSkills, SKILLS_KEY } from '../engine/api';
import { pathTo } from '../engine/chatState';
import { finishDraft } from '../engine/keepOnLeave';
import { matchShortcut, overlayOpen, type ShortcutId } from '../engine/shortcuts';
import { usePrefs } from '../engine/prefs';
import { createImage, resetChat, retryReply, sendMessage, stopReply, useChatStore } from '../engine/store';
import type { ModelsResponse } from '../engine/types';
import { ArtifactHost } from './artifacts/ArtifactHost';
import { renderArtifactCard } from './artifacts/ArtifactCard';
import { ArtifactSlot } from './message/artifactSlot';
import { Composer, type ComposerHandle, type SendExtra } from './Composer';
import { ChatDialogs, ChatTitleMenu } from './compose/ChatMenus';
import { NEW_CHAT_DRAFT, useComposerDraft } from './compose/drafts';
import { SearchDialog } from './compose/SearchDialog';
import { ChatsPage } from './ChatsPage';
import { NowPlaying } from './NowPlaying';
import { ProjectBadge } from './projects/ProjectBadge';
import { ProjectPage } from './projects/ProjectPage';
import { ProjectsPage } from './projects/ProjectsPage';
import { ShareDialog } from './projects/ShareDialog';
import { MoveToProjectDialog } from './projects/MoveToProjectDialog';
import { downloadConversationMarkdown } from './projects/exportChat';
import { Drawer, Rail, Sidebar } from './Sidebar';
import { Skeleton, StateView } from './StateView';
import { IncognitoNote, IncognitoToggle } from './settings/Incognito';
import { SettingsPage } from './settings/SettingsPage';
import { Thread, type ThreadHandle } from './Thread';
import { TasksPage } from './tasks/TasksPage';
import { VoiceSettings } from './voice/VoiceSettings';
import { VoiceControls } from './voice/VoiceControls';

const Gallery = lazy(() => import('./artifacts/Gallery'));

type View = 'chat' | 'chats' | 'projects' | 'project' | 'artifacts' | 'settings' | 'tasks';

export function viewOf(pathname: string, params: { projectId?: string }): View {
  if (params.projectId) return 'project';
  if (pathname.startsWith('/vinaxai/chats')) return 'chats';
  if (pathname.startsWith('/vinaxai/projects')) return 'projects';
  if (pathname.startsWith('/vinaxai/artifacts')) return 'artifacts';
  if (pathname.startsWith('/vinaxai/settings')) return 'settings';
  if (pathname.startsWith('/vinaxai/tasks')) return 'tasks';
  return 'chat';
}

/** "Good morning, Asha": by the hour on this device. */
export function greeting(hour: number, name: string | null, t: (k: string, v?: Record<string, string>) => string): string {
  const part = hour < 5 || hour >= 17 ? 'evening' : hour < 12 ? 'morning' : 'afternoon';
  if (name) return part === 'morning' ? t('Good morning, {name}', { name }) : part === 'afternoon' ? t('Good afternoon, {name}', { name }) : t('Good evening, {name}', { name });
  return part === 'morning' ? t('Good morning') : part === 'afternoon' ? t('Good afternoon') : t('Good evening');
}

/** The new chat's starting points: each fills the composer, never sends. */
const STARTERS = [
  { label: 'Write', text: 'Help me write ', Icon: WriteIcon },
  { label: 'Learn', text: 'Explain simply how ', Icon: LearnIcon },
  { label: 'Code', text: 'Help me write code that ', Icon: CodeIcon },
  { label: 'Music for my mood', text: 'Suggest songs for this mood: ', Icon: SongIcon },
] as const;

/** A reply kept on this device when the page last closed mid-reply is saved first (never waits long). */
const draftSaved = (): Promise<unknown> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([finishDraft(), new Promise((r) => { timer = setTimeout(r, 4_000); })]).finally(() => clearTimeout(timer));
};

/** Keeps the composer above an on-screen keyboard that does not resize the page. */
function useKeyboardInset(el: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const node = el.current;
    if (!vv || !node) return;
    const apply = () => node.style.setProperty('--ax-kb', `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    return () => { vv.removeEventListener('resize', apply); vv.removeEventListener('scroll', apply); };
  }, [el]);
}

/** A system notification for a reply that finished while the tab was hidden (Settings → General; off by default). */
function notifyReplyDone(title: string | null, text: string): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || document.visibilityState !== 'hidden') return;
  try {
    const body = text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/[*_`#>|~]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
    const n = new Notification(title ? `VinaX AI · ${title}` : 'VinaX AI', { body, tag: 'vinaxai-reply', silent: true });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* not supported here */ }
}

/** The chat menu's actions that live elsewhere (share, move to a project); one left out is not shown. */
export interface ChatMenuExtra { onShare?: (id: string) => void; onMoveToProject?: (id: string) => void; onDownload?: (id: string) => void }

function ChatView({ id, firstName, composerRef, models, wide, chatExtra }: { id: string | undefined; firstName: string | null; composerRef: React.RefObject<ComposerHandle | null>; models: ModelsResponse; wide: boolean; chatExtra: ChatMenuExtra }): ReactNode {
  const voice = models.voice;
  const t = useT();
  const navigate = useNavigate();
  const conversationId = useChatStore((s) => s.conversationId);
  const messages = useChatStore((s) => s.messages);
  const leafId = useChatStore((s) => s.leafId);
  const streaming = useChatStore((s) => s.streaming);
  const replyId = useChatStore((s) => s.replyId);
  const notice = useChatStore((s) => s.notice);
  const finished = useChatStore((s) => s.finished);
  const dispatch = useChatStore((s) => s.dispatch);
  const title = useChatStore((s) => s.title);
  const notifyDone = usePrefs((s) => s.notifyDone);
  const thread = pathTo(messages, leafId);
  // The unsent text is kept per chat on this device (a reload keeps it; sending clears it).
  const [draft, setDraft] = useComposerDraft(id ?? NEW_CHAT_DRAFT);
  const threadRef = useRef<ThreadHandle>(null);

  // Open the chat in the address unless it is already on screen.
  const needLoad = !!id && id !== conversationId;
  const conv = useQuery({
    queryKey: ['vinaxai', 'conversation', id], queryFn: async () => { await draftSaved(); return getConversation(id!); },
    enabled: needLoad, staleTime: 0, gcTime: 0, retry: (n, e) => !(e instanceof AiError && e.status === 404) && n < 1,
  });
  useEffect(() => {
    if (needLoad && conv.data && conv.data.conversation.id === id) dispatch({ type: 'load', conversation: conv.data.conversation, messages: conv.data.messages });
  }, [needLoad, conv.data, id, dispatch]);
  // Another chat (or a new one) stops a reply still being written; the server keeps what was written.
  const latest = useRef({ conversationId, streaming });
  latest.current = { conversationId, streaming };
  useEffect(() => {
    const cur = latest.current;
    if (cur.streaming && cur.conversationId && id !== cur.conversationId) stopReply();
    if (!id && cur.conversationId) resetChat();
  }, [id]);
  // A new chat gets its own address once the server names it.
  useEffect(() => {
    const current = useChatStore.getState().conversationId;
    if (current && !id && current === conversationId) navigate(`/vinaxai/c/${current}`, { replace: true });
  }, [conversationId, id, navigate]);
  // The box keeps focus.
  useEffect(() => { composerRef.current?.focus(); }, [conversationId, composerRef]);
  // A finished reply in a hidden tab can tell you (if you asked for that in Settings).
  const finishedSeen = useRef(finished);
  useEffect(() => {
    if (finished === finishedSeen.current) return;
    finishedSeen.current = finished;
    if (!notifyDone) return;
    const reply = thread[thread.length - 1];
    if (reply?.role === 'assistant' && reply.text) notifyReplyDone(title, reply.text);
  }, [finished, notifyDone, thread, title]);

  const send = (extra?: SendExtra) => {
    const text = draft.trim();
    const files = extra?.files ?? [];
    if (!text && !files.length) return;
    setDraft('');
    threadRef.current?.pin();
    const run = extra?.image ? createImage(text, { perDay: models.images?.perDay }) : sendMessage(text, { files });
    void run.then((r) => {
      if (r.ok || !r.beforeStart) return;
      setDraft((d) => d || text);
      if (files.length) composerRef.current?.restoreFiles(files);
    });
  };
  // Dictated words join the draft (never sent on their own); the box keeps focus.
  const addDictation = (text: string) => { setDraft((d) => (d.trim() ? `${d.replace(/\s+$/, '')} ${text}` : text)); composerRef.current?.focus(); };
  const filesInChat = Object.values(messages).reduce((n, m) => n + (m.local ? 0 : m.files?.length ?? 0), 0);
  const retry = (userId: string) => { threadRef.current?.pin(); void retryReply(userId); };
  const noticeEl = notice && (
    <div className="ax-notice" role="alert">
      <span>{notice.message}</span>
      <button type="button" className="ax-chip" onClick={() => dispatch({ type: 'dismiss' })}>{t('Dismiss')}</button>
    </div>
  );

  if (needLoad) {
    if (conv.isError) {
      const gone = conv.error instanceof AiError && conv.error.status === 404;
      return gone
        ? <StateView kind="empty" title={t('This chat isn’t available')} body={t('It may have been deleted.')} action={<button type="button" className="ax-chip is-primary" onClick={() => navigate('/vinaxai')}>{t('New chat')}</button>} />
        : <StateView kind="error" title={t('This chat didn’t load')} action={<button type="button" className="ax-chip is-primary" onClick={() => void conv.refetch()}>{t('Try again')}</button>} />;
    }
    return <Skeleton shape="chat" />;
  }

  // One tree for a new chat and a conversation, so the composer (and its focus,
  // and a phone's keyboard) stays put when the first message turns one into the other.
  const empty = !thread.length;
  const hour = new Date().getHours();
  return (
    <div className={empty ? 'ax-chatview is-new' : 'ax-chatview'}>
      {empty ? (
        <>
          <div className="axs-incog-corner"><IncognitoToggle /></div>
          <h1 className="ax-greet"><AiSparkIcon className="ax-ico-xl ax-spark" />{greeting(hour, firstName, t)}</h1>
          <IncognitoNote shape="new" />
        </>
      ) : (
        <>
          <h1 className="sr-only">{title ?? 'VinaX AI'}</h1>
          {wide && conversationId && (
            <div className="axc-chat-head"><ChatTitleMenu id={conversationId} title={title} {...chatExtra} /></div>
          )}
          <Thread messages={thread} replyId={replyId} streaming={streaming} finished={finished} onRetry={retry} handle={threadRef} />
        </>
      )}
      <div className="ax-dock">
        {!empty && <NowPlaying shape="pill" />}
        {!empty && <IncognitoNote shape="chat" />}
        {noticeEl}
        {empty && <ProjectBadge />}
        <Composer
          ref={composerRef} value={draft} onChange={setDraft} onSend={send} onStop={() => stopReply()} streaming={streaming}
          placeholder={empty ? t('Ask anything') : t('Reply to VinaX AI')} autoFocus
          models={models} conversationId={conversationId} filesInChat={filesInChat}
          voice={<VoiceControls voice={voice} draft={draft} streaming={streaming} onText={addDictation} />}
        />
        {empty && (
          <div className="ax-starters">
            {STARTERS.map(({ label, text, Icon }) => (
              <button key={label} type="button" className="ax-starter" onClick={() => { setDraft(t(text)); composerRef.current?.focus(); }}>
                <Icon className="ax-ico-sm" />{t(label)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AiApp(): ReactNode {
  const t = useT();
  const { id, projectId } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const view = viewOf(pathname, { projectId });
  const account = useAccount();
  const firstName = account?.user.name?.trim().split(/\s+/)[0] ?? null;
  const layout = useLayoutClass();
  const wide = layout === 'expanded' || layout === 'large';
  const online = useOnlineStatus();
  const collapsed = usePrefs((s) => s.sidebarCollapsed);
  const setPrefs = usePrefs((s) => s.set);
  const [drawer, setDrawer] = useState(false);
  const title = useChatStore((s) => s.title);
  const conversationId = useChatStore((s) => s.conversationId);
  const composerRef = useRef<ComposerHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root);
  useEffect(() => { if (wide) setDrawer(false); }, [wide]);
  usePageTitle(view === 'chat' ? title ?? 'VinaX AI' : view === 'chats' ? t('Chats') : view === 'settings' ? t('Settings') : view === 'artifacts' ? t('Artifacts') : view === 'tasks' ? t('Tasks') : t('Projects'));

  // 'always': offline, the request fails at once (and the page says so) instead of waiting paused.
  const models = useQuery({ queryKey: ['vinaxai', 'models', account?.session ?? ''], queryFn: getModels, staleTime: 60_000, retry: 1, networkMode: 'always' });
  // Skills are matched on the device before a message is sent (engine/store.ts skillFor reads this cache).
  useQuery({ queryKey: SKILLS_KEY, queryFn: listSkills, staleTime: 5 * 60_000, enabled: !!account });
  // A model that left the list (switched off by the owner) falls back to Auto.
  const pickedModel = usePrefs((s) => s.model);
  useEffect(() => {
    const list = models.data?.models;
    if (Array.isArray(list) && pickedModel !== 'auto' && !list.some((m) => m.id === pickedModel)) setPrefs({ model: 'auto' });
  }, [models.data, pickedModel, setPrefs]);
  // A reply kept on this device when the page last closed mid-reply is saved now (once per visit).
  useEffect(() => { void finishDraft(); }, []);
  // Ctrl/Cmd+K: the search dialog (the app's own palette leaves this key to VinaX AI).
  const [searching, setSearching] = useState(false);
  // The page's keyboard shortcuts (engine/shortcuts.ts; listed in Settings › Shortcuts).
  const keys = useRef<(id: ShortcutId) => void>(() => undefined);
  keys.current = (sc) => {
    if (sc === 'search-chats') setSearching(true);
    else if (sc === 'new-chat') navigate('/vinaxai');
    else if (sc === 'toggle-sidebar') { if (wide) setPrefs({ sidebarCollapsed: !collapsed }); else setDrawer((d) => !d); }
    else if (sc === 'focus-composer') composerRef.current?.focus();
    else if (sc === 'settings') navigate('/vinaxai/settings/general');
    else if (sc === 'help') navigate('/vinaxai/settings/shortcuts');
    else if (sc === 'copy-last') {
      const st = useChatStore.getState();
      const last = [...pathTo(st.messages, st.leafId)].reverse().find((m) => m.role === 'assistant' && m.text);
      if (last && typeof navigator !== 'undefined' && navigator.clipboard) void navigator.clipboard.writeText(last.text).catch(() => undefined);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // With a dialog, menu or drawer open its keys (Escape too) stay with it.
      if (overlayOpen()) return;
      const sc = matchShortcut(e);
      if (!sc) return;
      e.preventDefault();
      keys.current(sc);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const openSearch = () => setSearching(true);
  // Share, Move to project and Download come from the projects part of VinaX AI.
  const [sharing, setSharing] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const chatExtra: ChatMenuExtra = { onShare: setSharing, onMoveToProject: setMoving, onDownload: (cid) => void downloadConversationMarkdown(cid) };
  const movingProject = useChatStore((s) => (s.conversationId === moving ? s.projectId : null));

  let body: ReactNode;
  if (models.isPending) body = <Skeleton shape={view === 'chat' ? (id ? 'chat' : 'new') : 'list'} />;
  // A request that never reached the server (no AiError) is a connection problem.
  else if (models.isError && (!online || !(models.error instanceof AiError))) body = <StateView kind="offline" title={t('You’re offline')} body={t('VinaX AI needs a connection. Your downloaded music still plays.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void models.refetch()}>{t('Try again')}</button>} />;
  else if (models.isError && models.error instanceof AiError && models.error.status === 401) body = <StateView kind="signed-out" title={t('Sign in to use VinaX AI')} action={<button type="button" className="ax-chip is-primary" onClick={() => navigate('/login?next=/vinaxai')}>{t('Sign in')}</button>} />;
  else if (models.isError || !models.data?.configured) body = <StateView kind="error" title={t('VinaX AI isn’t available right now')} body={t('Try again in a little while.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void models.refetch()}>{t('Try again')}</button>} />;
  else if (!models.data.enabled) body = <StateView kind="off" title={t('VinaX AI is switched off for now')} body={t('It will be back soon. Your music keeps playing.')} />;
  else if (view === 'chats') body = <ChatsPage />;
  else if (view === 'tasks') body = <TasksPage />;
  else if (view === 'project' && projectId) body = <ProjectPage projectId={projectId} />;
  else if (view === 'projects' || view === 'project') body = <ProjectsPage />;
  else if (view === 'artifacts') body = <Suspense fallback={<Skeleton shape="list" />}><Gallery /></Suspense>;
  else if (view === 'settings') body = <SettingsPage wide={wide} voice={<VoiceSettings voice={models.data.voice} />} />;
  else body = <ArtifactSlot.Provider value={renderArtifactCard}><ArtifactHost wide={wide}><ChatView id={id} firstName={firstName} composerRef={composerRef} models={models.data} wide={wide} chatExtra={chatExtra} /></ArtifactHost></ArtifactSlot.Provider>;

  const currentId = view === 'chat' ? conversationId : null;
  const sideProps = { currentId, onSearch: openSearch };
  return (
    <div ref={root} className={`ax ${wide ? 'is-wide' : 'is-narrow'}${wide && collapsed ? ' is-collapsed' : ''}`}>
      {wide && (collapsed
        ? <Rail onSearch={openSearch} onExpand={() => setPrefs({ sidebarCollapsed: false })} />
        : <aside className="ax-side-wrap"><Sidebar {...sideProps} onCollapse={() => setPrefs({ sidebarCollapsed: true })} /></aside>)}
      <div className="ax-main">
        {!wide && (
          <header className="ax-phone-head">
            <button type="button" className="ax-icon-btn" onClick={() => setDrawer(true)} aria-label={t('Open menu')} aria-expanded={drawer}><MenuIcon className="ax-ico" /></button>
            {view === 'chat' && conversationId && models.data?.enabled
              ? <div className="ax-phone-title"><ChatTitleMenu id={conversationId} title={title} phone {...chatExtra} /></div>
              : <p className="ax-phone-title">{view === 'chat' ? title ?? 'VinaX AI' : view === 'chats' ? t('Chats') : view === 'tasks' ? t('Tasks') : 'VinaX AI'}</p>}
            <button type="button" className="ax-icon-btn" onClick={() => navigate('/vinaxai')} aria-label={t('New chat')}><NewChatIcon className="ax-ico" /></button>
          </header>
        )}
        {body}
      </div>
      {!wide && <Drawer open={drawer} onClose={() => setDrawer(false)} {...sideProps} />}
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
      <ChatDialogs />
      {sharing && <ShareDialog conversationId={sharing} open onClose={() => setSharing(null)} />}
      {moving && <MoveToProjectDialog conversationId={moving} currentProjectId={movingProject} open onClose={() => setMoving(null)} />}
    </div>
  );
}
