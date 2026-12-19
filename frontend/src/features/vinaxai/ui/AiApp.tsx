/**
 * VinaX AI — the page (README.md (VinaX AI) "The page"): the shell around
 * whichever view the address names, and the states it can be in before any
 * of them (loading, offline, unavailable, switched off).
 *
 *   /vinaxai                   a new chat
 *   /vinaxai/c/:id             a chat
 *   /vinaxai/chats             every chat, with search
 *   /vinaxai/projects, /project/:projectId, /artifacts, /settings/:section
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AiSparkIcon, LearnIcon, MenuIcon, NewChatIcon, CodeIcon, SongIcon, WriteIcon } from '@/components/Icons';
import { useAccount } from '@/components/useAccount';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useT } from '@/i18n';
import { AiError, getConversation, getModels } from '../engine/api';
import { pathTo } from '../engine/chatState';
import { finishDraft } from '../engine/keepOnLeave';
import { usePrefs } from '../engine/prefs';
import { resetChat, retryReply, sendMessage, stopReply, useChatStore } from '../engine/store';
import { Composer, type ComposerHandle } from './Composer';
import { ChatsPage } from './ChatsPage';
import { NowPlaying } from './NowPlaying';
import { Drawer, Rail, Sidebar } from './Sidebar';
import { Skeleton, StateView } from './StateView';
import { Thread } from './Thread';

type View = 'chat' | 'chats' | 'projects' | 'project' | 'artifacts' | 'settings';

export function viewOf(pathname: string, params: { projectId?: string }): View {
  if (params.projectId) return 'project';
  if (pathname.startsWith('/vinaxai/chats')) return 'chats';
  if (pathname.startsWith('/vinaxai/projects')) return 'projects';
  if (pathname.startsWith('/vinaxai/artifacts')) return 'artifacts';
  if (pathname.startsWith('/vinaxai/settings')) return 'settings';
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

function ChatView({ id, firstName, composerRef }: { id: string | undefined; firstName: string | null; composerRef: React.RefObject<ComposerHandle | null> }): ReactNode {
  const t = useT();
  const navigate = useNavigate();
  const conversationId = useChatStore((s) => s.conversationId);
  const messages = useChatStore((s) => s.messages);
  const leafId = useChatStore((s) => s.leafId);
  const streaming = useChatStore((s) => s.streaming);
  const replyId = useChatStore((s) => s.replyId);
  const notice = useChatStore((s) => s.notice);
  const dispatch = useChatStore((s) => s.dispatch);
  const title = useChatStore((s) => s.title);
  const thread = pathTo(messages, leafId);
  const [draft, setDraft] = useState('');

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
  useEffect(() => { composerRef.current?.focus(); }, [conversationId, composerRef]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    void sendMessage(text).then((r) => { if (!r.ok && r.beforeStart) setDraft((d) => d || text); });
  };
  const composer = (placeholder: string, autoFocus = false) => (
    <Composer ref={composerRef} value={draft} onChange={setDraft} onSend={send} onStop={stopReply} streaming={streaming} placeholder={placeholder} autoFocus={autoFocus} />
  );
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

  if (!thread.length) {
    const hour = new Date().getHours();
    return (
      <div className="ax-new">
        <div className="ax-new-inner">
          <h1 className="ax-greet"><AiSparkIcon className="ax-ico-xl ax-spark" />{greeting(hour, firstName, t)}</h1>
          {noticeEl}
          {composer(t('Ask anything'), true)}
          <div className="ax-starters">
            {STARTERS.map(({ label, text, Icon }) => (
              <button key={label} type="button" className="ax-starter" onClick={() => { setDraft(t(text)); composerRef.current?.focus(); }}>
                <Icon className="ax-ico-sm" />{t(label)}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }
  return (
    <>
      <h1 className="sr-only">{title ?? 'VinaX AI'}</h1>
      <Thread messages={thread} replyId={replyId} streaming={streaming} onRetry={(userId) => void retryReply(userId)} />
      <div className="ax-dock">
        <NowPlaying shape="pill" />
        {noticeEl}
        {composer(t('Reply to VinaX AI'))}
      </div>
    </>
  );
}

function Rebuilding({ title }: { title: string }): ReactNode {
  const t = useT();
  return (
    <>
      <h1 className="sr-only">{title}</h1>
      <StateView kind="empty" title={title} body={t('This part of VinaX AI is being rebuilt. Your saved work is safe.')} />
    </>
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
  usePageTitle(view === 'chat' ? title ?? 'VinaX AI' : view === 'chats' ? t('Chats') : view === 'settings' ? t('Settings') : view === 'artifacts' ? t('Artifacts') : t('Projects'));

  const models = useQuery({ queryKey: ['vinaxai', 'models', account?.session ?? ''], queryFn: getModels, staleTime: 60_000, retry: 1 });
  const search = () => navigate('/vinaxai/chats?search=1');
  // Ctrl/Cmd+K opens search from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); search(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let body: ReactNode;
  if (models.isPending) body = <Skeleton shape={view === 'chat' ? (id ? 'chat' : 'new') : 'list'} />;
  else if (models.isError && !online) body = <StateView kind="offline" title={t('You’re offline')} body={t('VinaX AI needs a connection. Your downloaded music still plays.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void models.refetch()}>{t('Try again')}</button>} />;
  else if (models.isError && models.error instanceof AiError && models.error.status === 401) body = <StateView kind="signed-out" title={t('Sign in to use VinaX AI')} action={<button type="button" className="ax-chip is-primary" onClick={() => navigate('/login?next=/vinaxai')}>{t('Sign in')}</button>} />;
  else if (models.isError || !models.data?.configured) body = <StateView kind="error" title={t('VinaX AI isn’t available right now')} body={t('Try again in a little while.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void models.refetch()}>{t('Try again')}</button>} />;
  else if (!models.data.enabled) body = <StateView kind="off" title={t('VinaX AI is switched off for now')} body={t('It will be back soon. Your music keeps playing.')} />;
  else if (view === 'chats') body = <ChatsPage />;
  else if (view === 'projects' || view === 'project') body = <Rebuilding title={t('Projects')} />;
  else if (view === 'artifacts') body = <Rebuilding title={t('Artifacts')} />;
  else if (view === 'settings') body = <Rebuilding title={t('Settings')} />;
  else body = <ChatView id={id} firstName={firstName} composerRef={composerRef} />;

  const currentId = view === 'chat' ? conversationId : null;
  const sideProps = { currentId, onSearch: search };
  return (
    <div ref={root} className={`ax ${wide ? 'is-wide' : 'is-narrow'}${wide && collapsed ? ' is-collapsed' : ''}`}>
      {wide && (collapsed
        ? <Rail onSearch={search} onExpand={() => setPrefs({ sidebarCollapsed: false })} />
        : <aside className="ax-side-wrap"><Sidebar {...sideProps} onCollapse={() => setPrefs({ sidebarCollapsed: true })} /></aside>)}
      <div className="ax-main">
        {!wide && (
          <header className="ax-phone-head">
            <button type="button" className="ax-icon-btn" onClick={() => setDrawer(true)} aria-label={t('Open menu')} aria-expanded={drawer}><MenuIcon className="ax-ico" /></button>
            <p className="ax-phone-title">{view === 'chat' ? title ?? 'VinaX AI' : view === 'chats' ? t('Chats') : 'VinaX AI'}</p>
            <button type="button" className="ax-icon-btn" onClick={() => navigate('/vinaxai')} aria-label={t('New chat')}><NewChatIcon className="ax-ico" /></button>
          </header>
        )}
        {body}
      </div>
      {!wide && <Drawer open={drawer} onClose={() => setDrawer(false)} {...sideProps} />}
    </div>
  );
}
