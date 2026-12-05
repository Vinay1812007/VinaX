/**
 * VinaX AI — the chat at /vinaxai and /vinaxai/c/:id.
 *
 *   wide (≥1024px):  [ sidebar 260px, collapsible ] [ header · thread · composer ]
 *   narrow:          [ header ☰ · thread · composer ]  + the sidebar as a drawer
 *
 * A new chat opens on a greeting with the composer in the middle, suggestion
 * chips that fill in a starter (they never send), a Research switch and the
 * recent chats (RecentChats.tsx); the header's
 * Incognito button makes the new chat one that never uses memory. Signed-out
 * visitors never get here: the app's sign-in gate answers first.
 * /vinaxai/projects and /vinaxai/project/:projectId show the projects in the
 * same frame (Projects.tsx, lazy); a project's page uses this composer to
 * start a chat in the project. /vinaxai/chats lists every chat (AllChats.tsx).
 * Keyboard shortcuts (shortcuts.ts), "Ask about this" on a selection
 * (useSelectionAsk.ts) and the finished-reply notification live here too.
 * See README.md (VinaX AI).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAccount } from '@/components/useAccount';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import * as m from 'motion/react-m';
import { lift, TWEEN } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';

/** The reply follows its question by a beat (seconds). */
const TURN_REPLY_DELAY = TWEEN.quick.duration / 2;
import { haptic } from '@/services/native';
import { AiError, CONNECTORS_KEY, getConversation, getModels, listConnectors, listProjects, listSkills, PROJECTS_KEY, SKILLS_KEY } from './api';
import { onPinChange, pickableSkills, pinnedSkill, pinSkill } from './skills';
import { toggleConnector } from './ConnectorsSettings';
import { pathTo } from './chatState';
import { chatContext } from './live/liveOptions';
import { useLiveCall } from './live/liveCall';
import { Composer, type ComposerHandle } from './Composer';
import { AssistantMessage, UserMessage } from './Message';
import { NowPlayingPill } from './NowPlayingPill';
import { finishDraft } from './keepOnLeave';
import { usePrefs } from './prefs';
import { SideRail, Sidebar } from './Sidebar';
import { continueReply, createImage, resetChat, retryReply, selectBranch, sendMessage, setIncognito, setResearch, stopReply, useChatStore } from './store';
import { useDismiss } from './useDismiss';
import { usePendingFiles } from './usePendingFiles';
import { PendingChips } from './FileChips';
import type { FileRef } from './types';
import { ArtifactPanel } from './ArtifactPanel';
import { usePanel } from './artifactStore';
import { artifactsOf, collectVersions, hasPreview, type Artifact, mayHaveArtifacts } from './artifacts';
import { ArrowDownIcon, CloseIcon, CodeIcon, DiagramIcon, FolderIcon, IncognitoIcon, MenuIcon, NewChatIcon, PencilIcon, QuoteIcon, ResearchIcon, RetryIcon, SettingsIcon, ShareIcon, SkillIcon, SparkIcon, ThinkIcon, WaveIcon } from './icons';
import { useVoiceDictation } from './useVoiceDictation';
import { dismissReadNotice, stopReading, useReadAloud } from './readAloud';
import { settingsPageOf, type SettingsSection } from './settingsPages';
import { PaneSkeleton } from './Skeleton';
import { ShareDialog } from './ShareDialog';
import { RecentChats } from './RecentChats';
import { matchShortcut } from './shortcuts';
import { useSelectionAsk, withQuote } from './useSelectionAsk';
import { copyText } from './CodeBlock';
import { toast } from '@/store/toastStore';

/** Projects load only when a project page opens; the Chats page and the shortcuts dialog likewise. */
const ProjectsArea = lazy(() => import('./Projects'));
const AllChatsArea = lazy(() => import('./AllChats'));
const SettingsArea = lazy(() => import('./SettingsPage').then((m) => ({ default: m.SettingsView })));
const ShortcutsDialog = lazy(() => import('./ShortcutsDialog').then((m) => ({ default: m.ShortcutsDialog })));

/** A system notification for a reply that finished while the tab was in the background (Settings → General). */
export function notifyReplyDone(title: string | null, text: string): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || document.visibilityState !== 'hidden') return;
  try {
    const n = new Notification(title ? `VinaX AI · ${title}` : 'VinaX AI replied', { body: plainText(text).slice(0, 160), tag: 'vinaxai-reply', silent: true });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* not supported here */ }
}

/** Markdown made readable aloud: code blocks named, not read; markup characters dropped. */
export function plainText(md: string): string {
  return md.replace(/<artifact[\s\S]*?(<\/artifact>|$)/g, ' (an artifact) ').replace(/```[\s\S]*?(```|$)/g, ' (code) ').replace(/[*_`#>|~]+/g, '').replace(/\[(\d+)\]/g, '').replace(/\s+/g, ' ').trim();
}

export function greeting(hour: number, name: string | null): string {
  const part = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

/** The page's drafts of replies kept when it last closed, sent (or given up on after 4 s). */
const draftSaved = (): Promise<unknown> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([finishDraft(), new Promise((r) => { timer = setTimeout(r, 4_000); })]).finally(() => clearTimeout(timer));
};

/** The empty state's chips: each fills the composer with a starter, never sends. */
export const STARTERS: Array<{ label: string; text: string; icon: (p: { className?: string }) => ReactNode }> = [
  { label: 'Write', text: 'Help me write ', icon: PencilIcon },
  { label: 'Learn', text: 'Explain in simple terms how ', icon: ThinkIcon },
  { label: 'Code', text: 'Help me write code that ', icon: CodeIcon },
  { label: 'Visualise', text: 'Show me an animated 3D visual that explains ', icon: DiagramIcon },
  { label: 'Quiz me', text: 'Quiz me on ', icon: SparkIcon },
  { label: 'Music', text: 'Recommend songs like ', icon: WaveIcon },
];

function Calm({ title, body, action }: { title: string; body: string; action?: ReactNode }): ReactNode {
  return (
    <div className="vx-ai-calm" role="status">
      <SparkIcon className="w-8 h-8" />
      <h2>{title}</h2>
      <p>{body}</p>
      {action}
    </div>
  );
}

/** Keeps the composer above an on-screen keyboard that does not resize the page (visualViewport). */
function useKeyboardInset(el: React.RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const node = el.current;
    if (!vv || !node) return;
    const apply = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      node.style.setProperty('--vx-ai-kb', `${inset}px`);
    };
    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    return () => {
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
    };
  }, [el]);
}

export function ChatView(): ReactNode {
  const { id, projectId: projectPage, section: settingsSection } = useParams();
  const { pathname } = useLocation();
  // Which page: a chat, every chat, the projects list or one project.
  const view: 'chat' | 'chats' | 'projects' | 'project' | 'settings' = projectPage ? 'project' : pathname.startsWith('/vinaxai/projects') ? 'projects' : pathname.startsWith('/vinaxai/chats') ? 'chats' : pathname.startsWith('/vinaxai/settings') ? 'settings' : 'chat';
  const navigate = useNavigate();
  const account = useAccount();
  const firstName = account?.user.name?.trim().split(/\s+/)[0] ?? null;
  // Expanded and up (1024px): the chat list sits beside the chat.
  const layoutClass = useLayoutClass();
  const wide = layoutClass === 'expanded' || layoutClass === 'large';
  const reducedMotionOn = useReducedMotionPref();
  const prefs = usePrefs();

  const conversationId = useChatStore((s) => s.conversationId);
  const title = useChatStore((s) => s.title);
  const chatProject = useChatStore((s) => s.projectId);
  const messages = useChatStore((s) => s.messages);
  const leafId = useChatStore((s) => s.leafId);
  const streaming = useChatStore((s) => s.streaming);
  const replyId = useChatStore((s) => s.replyId);
  const notice = useChatStore((s) => s.notice);
  const finished = useChatStore((s) => s.finished);
  const incognito = useChatStore((s) => s.incognito);
  const dispatch = useChatStore((s) => s.dispatch);
  const thread = useMemo(() => pathTo(messages, leafId), [messages, leafId]);
  const versions = useMemo(() => collectVersions(thread), [thread]);
  const panel = usePanel();
  const versionOf = (id: string, messageId: string) => (versions.get(id)?.findIndex((v) => v.messageId === messageId) ?? 0) + 1;
  const openArtifact = (a: { id: string; type: Parameters<typeof hasPreview>[0] }, messageId: string) =>
    panel.show(a.id, Math.max(0, versionOf(a.id, messageId) - 1), { tab: hasPreview(a.type) ? 'preview' : 'code' });

  // While a reply writes an artifact, the panel opens on it and fills live
  // (once per artifact: closing it is respected); when the reply is done it
  // turns to Preview.
  const autoOpened = useRef(new Set<string>());
  const liveReply = streaming && replyId ? messages[replyId] : undefined;
  const liveArtifact = (liveReply && mayHaveArtifacts(liveReply.text)) ? artifactsOf(liveReply.text).pop() : undefined;
  useEffect(() => {
    if (!liveArtifact || !replyId) return;
    const key = `${replyId}:${liveArtifact.id}`;
    if (autoOpened.current.has(key)) return;
    autoOpened.current.add(key);
    panel.show(liveArtifact.id, null, { tab: 'code', following: true });
  }, [liveArtifact?.id, replyId, panel, liveArtifact]);
  // A reply that finished too fast to be caught while it was written still opens its artifact once (Claude does too).
  const wasStreaming = useRef<string | null>(null);
  useEffect(() => {
    if (streaming && replyId) { wasStreaming.current = replyId; return; }
    const done = wasStreaming.current;
    wasStreaming.current = null;
    const reply = done ? messages[done] : undefined;
    if (!done || !reply || !mayHaveArtifacts(reply.text)) return;
    const last = artifactsOf(reply.text).pop();
    if (!last || last.incomplete) return;
    const key = `${done}:${last.id}`;
    if (autoOpened.current.has(key)) return;
    autoOpened.current.add(key);
    usePanel.getState().show(last.id, null, { tab: hasPreview(last.type) ? 'preview' : 'code' });
  }, [streaming, replyId, messages]);
  useEffect(() => {
    if (streaming || !panel.following || !panel.open) return;
    const latest = versions.get(panel.open.id)?.slice(-1)[0]?.artifact;
    if (latest && hasPreview(latest.type)) panel.setTab('preview');
    else usePanel.setState({ following: false });
  }, [streaming, panel, versions]);
  // Another chat closes the panel.
  useEffect(() => { usePanel.getState().close(); }, [conversationId]);

  usePageTitle(view === 'chat' ? title ?? 'VinaX AI' : view === 'chats' ? 'Chats' : view === 'settings' ? 'Settings' : 'Projects');
  // The project a chat is in, named in the header with a link back to it.
  const projects = useQuery({ queryKey: PROJECTS_KEY, queryFn: listProjects, staleTime: 60_000, enabled: view === 'chat' && !!chatProject });
  const inProject = view === 'chat' && chatProject ? projects.data?.items.find((p) => p.id === chatProject) ?? null : null;

  const models = useQuery({ queryKey: ['vinaxai', 'models', account?.session ?? ''], queryFn: getModels, staleTime: 60_000, retry: 1 });
  const pickerModels = useMemo(() => models.data?.models ?? [], [models.data]);
  // A model that left the list (switched off by the owner) falls back to Auto.
  useEffect(() => {
    if (models.data && prefs.model !== 'auto' && !pickerModels.some((m) => m.id === prefs.model)) prefs.set({ model: 'auto' });
  }, [models.data, pickerModels, prefs]);

  // Open the conversation in the address, unless it is already the one on screen.
  const needLoad = !!id && id !== conversationId;
  // A reply kept on this device when the page last closed mid-reply is saved first (keepOnLeave.ts; never waits long).
  const conv = useQuery({ queryKey: ['vinaxai', 'conversation', id], queryFn: async () => { await draftSaved(); return getConversation(id!); }, enabled: needLoad, staleTime: 0, gcTime: 0, retry: (n, e) => !(e instanceof AiError && e.status === 404) && n < 1 });
  useEffect(() => {
    if (needLoad && conv.data && conv.data.conversation.id === id) dispatch({ type: 'load', conversation: conv.data.conversation, messages: conv.data.messages });
  }, [needLoad, conv.data, id, dispatch]);

  // Opening another chat (or a new one) stops a reply still being written:
  // the server keeps what was written so far.
  const latest = useRef({ conversationId, streaming });
  latest.current = { conversationId, streaming };
  useEffect(() => {
    const cur = latest.current;
    if (cur.streaming && cur.conversationId && id !== cur.conversationId) stopReply();
    if (!id && cur.conversationId) resetChat();
  }, [id]);

  // A new conversation gets its own address once the server names it (read
  // fresh: leaving a chat for the projects pages has just reset it).
  useEffect(() => {
    const current = useChatStore.getState().conversationId;
    if (current && !id && current === conversationId) navigate(`/vinaxai/c/${current}`, { replace: view === 'chat' });
  }, [conversationId, id, navigate, view]);

  const [draft, setDraft] = useState('');
  const composer = useRef<ComposerHandle>(null);
  // Research (the + menu): the next messages run several searches and answer with a report; off again on a new chat.
  const [research, setResearchOn] = useState(false);
  const researchOffered = !!models.data?.research;
  const toggleResearch = (on: boolean) => { setResearchOn(on); setResearch(on); };
  useEffect(() => { if (!researchOffered && research) toggleResearch(false); }, [researchOffered, research]);
  // "Ask about this": a selection in a reply, quoted above the composer (useSelectionAsk.ts).
  const [quote, setQuote] = useState<string | null>(null);
  useEffect(() => { setQuote(null); }, [conversationId]);
  // Replies kept on this device when the page last closed mid-reply are saved now (once per page load).
  useEffect(() => { void finishDraft(); }, []);
  // The now-playing pill's "Ask about this song": fills the composer, never sends (like the starters).
  const askAbout = (text: string) => {
    setDraft((d) => (d.trim() ? `${d.replace(/\s+$/, '')} ${text}` : text));
    requestAnimationFrame(() => composer.current?.focus());
  };

  // Voice: dictation into the draft, Read aloud, Live voice and its settings.
  const voice = models.data?.voice;
  const dictation = useVoiceDictation((text) => {
    setDraft((d) => (d.trim() ? `${d.replace(/\s+$/, '')} ${text}` : text));
    requestAnimationFrame(() => composer.current?.focus());
  });
  const readNotice = useReadAloud((s) => s.notice);
  // Settings is a page of its own (SettingsPage.tsx): opening a section goes there.
  const setSettings = (section: SettingsSection | null): void => { if (section) navigate(`/vinaxai/settings/${settingsPageOf(section)}`); };
  const [sharing, setSharing] = useState(false);
  // Share is offered for a saved chat with messages.
  const canShare = !!conversationId && thread.some((m) => !m.local);
  useEffect(() => { setSharing(false); }, [conversationId]);
  useEffect(() => () => stopReading(), []);
  useEffect(() => { stopReading(); }, [conversationId]);
  // Live voice is app-wide (live/liveCall.ts): it goes on while the listener browses, and LiveHost
  // (AppLayout) reloads the chat it was saved into when it ends.
  const openLive = () => {
    stopReading();
    if (streaming) stopReply();
    useLiveCall.getState().open({
      conversationId, parentMessageId: leafId, thinking: prefs.thinking === 'extended' || prefs.thinking === 'max', voice: prefs.liveVoice, model: prefs.liveModel, micId: prefs.micId,
      searchAllowed: !!voice?.liveSearch, search: !!voice?.liveSearch && prefs.liveSearch,
      voiceInfo: voice, context: chatContext(thread), incognito,
    });
  };
  const stick = useRef(true);
  // Files in this chat so far, against the 20-per-chat limit.
  const filesInChat = useMemo(() => Object.values(messages).reduce((n, m) => n + (m.files?.length ?? 0), 0), [messages]);
  const tray = usePendingFiles(conversationId, filesInChat);
  const pickedModel = prefs.model === 'auto' ? null : pickerModels.find((m) => m.id === prefs.model) ?? null;
  const cannotSee = tray.hasImages && !!pickedModel && !pickedModel.flags.vision;
  const visionModel = pickerModels.find((m) => m.flags.vision && m.available);
  // Connectors (the + menu): the built-in ones the Worker offers and the listener's own, each on or off on this device.
  const connectorsInfo = models.data?.connectors;
  const myConnectors = useQuery({ queryKey: CONNECTORS_KEY, queryFn: listConnectors, staleTime: 60_000, enabled: !!connectorsInfo?.enabled && !!connectorsInfo.custom });
  const connectorPrefs = prefs.connectors;
  const connectorItems = useMemo(() => {
    if (!connectorsInfo?.enabled) return [];
    const custom = (myConnectors.data?.items ?? []).filter((c) => c.enabled && c.tools.length);
    return [
      ...connectorsInfo.builtin.map((c) => ({ id: c.id, name: c.name, sub: c.description, on: connectorPrefs.includes(c.id) })),
      ...custom.map((c) => ({ id: c.id, name: c.name, sub: `${c.tools.length === 1 ? '1 tool' : `${c.tools.length} tools`}: ${c.tools.slice(0, 3).map((t) => t.name).join(', ')}`, on: connectorPrefs.includes(c.id) })),
    ];
  }, [connectorsInfo, myConnectors.data, connectorPrefs]);
  const connectors = connectorsInfo?.enabled ? { items: connectorItems, onToggle: toggleConnector, onManage: () => setSettings('connectors') } : undefined;

  // Skills (skills.ts): the list is loaded with the chat so a message can be matched as it is sent;
  // one picked in the + menu is shown above the message box until it is sent or removed.
  const skillsList = useQuery({ queryKey: SKILLS_KEY, queryFn: listSkills, staleTime: 5 * 60_000, enabled: !!account });
  const skillItems = useMemo(() => pickableSkills(skillsList.data, prefs.skillsOff), [skillsList.data, prefs.skillsOff]);
  const [pinned, setPinned] = useState<string | null>(pinnedSkill);
  useEffect(() => onPinChange(() => setPinned(pinnedSkill())), []);
  const pinnedItem = skillItems.find((k) => k.id === pinned) ?? null;
  const skills = skillItems.length ? { items: skillItems.map((k) => ({ id: k.id, name: k.name, slash: k.slash })), pinned, onPick: (id: string | null) => { pinSkill(id); requestAnimationFrame(() => composer.current?.focus()); }, onManage: () => setSettings('capabilities') } : undefined;

  // Create image (the + menu), when the owner has it on: the next Send makes a picture.
  const imagesInfo = models.data?.images?.enabled ? models.data.images : null;
  const [imageMode, setImageMode] = useState(false);
  useEffect(() => { if (!imagesInfo) setImageMode(false); }, [imagesInfo]);
  const makeImage = async () => {
    const text = draft;
    setDraft('');
    haptic('light');
    stick.current = true;
    const out = await createImage(text, { perDay: imagesInfo?.perDay, ...(view === 'project' && projectPage ? { projectId: projectPage } : {}) });
    if (out.ok) setImageMode(false);
    else if (out.beforeStart) setDraft((d) => d || text);
  };
  const send = async () => {
    if (imageMode && imagesInfo) return makeImage();
    const typed = draft;
    const quoted = quote;
    const text = withQuote(quoted, typed);
    const files = tray.take();
    setDraft('');
    setQuote(null);
    haptic('light');
    stick.current = true;
    const out = await sendMessage(text, { files, ...(view === 'project' && projectPage ? { projectId: projectPage } : {}) });
    if (!out.ok && out.beforeStart) {
      setDraft((d) => d || typed);
      setQuote((q) => q ?? quoted);
      tray.restore(files);
    }
  };
  // "Fix it" on a failed preview: ask for a corrected artifact, with the error the preview gave.
  // Asked of the model that wrote the artifact when it is still offered (Auto would send a repair to a smaller model).
  const fixArtifact = (a: Artifact, error: string, modelId?: string | null) => {
    if (useChatStore.getState().streaming) return;
    stick.current = true;
    const what = a.type === 'mermaid' ? 'diagram' : a.type === 'svg' ? 'picture' : a.type === 'react' ? 'component' : 'page';
    const same = modelId && pickerModels.find((m) => m.id === modelId && m.available) ? modelId : null;
    void sendMessage(`The ${what} "${a.title || 'artifact'}" didn't work. The preview said:\n\n${error.slice(0, 600)}\n\nPlease fix it and send the complete corrected artifact.`, same ? { choice: { mode: 'model', model: same } } : {});
  };
  // A questions block's choices: sent as the listener's next message.
  const answerQuestions = useCallback((text: string) => {
    if (useChatStore.getState().streaming) return;
    stick.current = true;
    void sendMessage(text);
  }, []);
  const edit = (parentId: string | null, files?: FileRef[]) => (text: string) => {
    stick.current = true;
    void sendMessage(text, { parentId, files });
  };
  const [dragging, setDragging] = useState(false);
  const onDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    setDragging(false);
    tray.add(e.dataTransfer.files);
  };

  // Follow new output unless the listener scrolled up.
  const scroller = useRef<HTMLDivElement>(null);
  const [showJump, setShowJump] = useState(false);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = near;
    setShowJump(!near);
  };
  const jump = () => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    stick.current = true;
    setShowJump(false);
  };
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, leafId]);

  // Opened from the artifacts gallery (?m=<reply>&a=<artifact>): show that
  // reply's branch, scroll to it and open its artifact, once.
  const [params, setParams] = useSearchParams();
  const jumpTo = params.get('m');
  const jumpArtifact = params.get('a');
  useEffect(() => {
    if (!jumpTo || !id || conversationId !== id || streaming) return;
    if (!messages[jumpTo]) { setParams({}, { replace: true }); return; }
    if (!thread.some((m) => m.id === jumpTo)) { selectBranch(jumpTo); return; }
    setParams({}, { replace: true });
    stick.current = false;
    const v = jumpArtifact ? versions.get(jumpArtifact) : undefined;
    const at = v?.findIndex((x) => x.messageId === jumpTo) ?? -1;
    if (v && at >= 0) usePanel.getState().show(jumpArtifact!, at, { tab: hasPreview(v[at].artifact.type) ? 'preview' : 'code' });
    requestAnimationFrame(() => [...(scroller.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [])].find((el) => el.dataset.messageId === jumpTo)?.scrollIntoView({ block: 'start' }));
  }, [jumpTo, jumpArtifact, id, conversationId, streaming, messages, thread, versions, setParams]);

  // Announce a finished reply (only then) to screen readers, and to the device when the tab is in the background.
  const [announce, setAnnounce] = useState('');
  useEffect(() => {
    if (!finished) return;
    const last = thread[thread.length - 1];
    if (last?.role === 'assistant') {
      setAnnounce(last.error ? last.error.message : `VinaX AI replied: ${plainText(last.text).slice(0, 400)}`);
      if (usePrefs.getState().notifyDone && !last.error && last.text) notifyReplyDone(title, last.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  useEffect(() => { composer.current?.focus(); }, [conversationId]);

  // The sidebar: a column on wide screens (collapsible), a drawer otherwise.
  const [drawer, setDrawer] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  useDismiss(drawer && !wide, () => setDrawer(false), [drawerRef]);
  useEffect(() => {
    if (!drawer || wide) return;
    const back = menuButton.current;
    drawerRef.current?.querySelector<HTMLElement>('button, a, input')?.focus();
    return () => back?.focus();
  }, [drawer, wide]);
  const trapTab = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || wide) return;
    const f = [...(drawerRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input') ?? [])];
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const sideOpen = wide ? !prefs.sidebarCollapsed : drawer;

  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root);
  const selection = useSelectionAsk(root, view === 'chat' && !!conversationId && !streaming);
  const askAboutSelection = () => {
    if (!selection) return;
    setQuote(selection.text);
    document.getSelection()?.removeAllRanges();
    requestAnimationFrame(() => composer.current?.focus());
  };

  const newChat = () => {
    resetChat();
    tray.clear();
    setDraft('');
    setQuote(null);
    setResearchOn(false);
    setImageMode(false);
    setDrawer(false);
    navigate('/vinaxai');
    composer.current?.focus();
  };

  // Keyboard shortcuts (shortcuts.ts), the way Claude's chat has them.
  const [shortcuts, setShortcuts] = useState(false);
  const act = useRef<(id: NonNullable<ReturnType<typeof matchShortcut>>) => void>(() => undefined);
  act.current = (which) => {
    switch (which) {
      case 'new-chat': newChat(); break;
      case 'toggle-sidebar': if (wide) prefs.set({ sidebarCollapsed: !prefs.sidebarCollapsed }); else setDrawer((d) => !d); break;
      case 'search-chats':
        if (wide) prefs.set({ sidebarCollapsed: false }); else setDrawer(true);
        requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>('.vx-ai-side-search input')?.focus());
        break;
      case 'focus-composer': composer.current?.focus(); break;
      case 'copy-last': {
        const last = [...thread].reverse().find((m) => m.role === 'assistant' && m.text.trim());
        if (last) void copyText(last.text, 'Reply copied'); else toast('No reply to copy yet');
        break;
      }
      case 'settings': setSettings('general'); break;
      case 'help': setShortcuts(true); break;
    }
  };
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      // Escape in the message box stops the reply being written.
      if (e.key === 'Escape' && !e.shiftKey && !e.metaKey && !e.ctrlKey && (e.target as HTMLElement | null)?.id === 'vx-ai-input') {
        if (useChatStore.getState().streaming) { e.preventDefault(); stopReply(); }
        return;
      }
      const which = matchShortcut(e);
      if (!which) return;
      e.preventDefault();
      act.current(which);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const composerEl = (
    <Composer
      ref={composer}
      value={draft}
      onChange={setDraft}
      onSend={() => void send()}
      onStop={stopReply}
      streaming={streaming}
      models={pickerModels}
      model={prefs.model}
      onModel={(m) => prefs.set({ model: m })}
      thinking={prefs.thinking}
      onThinking={(v) => prefs.set({ thinking: v })}
      autoThinking={models.data?.autoThinking}
      search={models.data?.search ? { value: prefs.webSearch, onChange: (v) => prefs.set({ webSearch: v }) } : undefined}
      tray={(
        <>
          {pinnedItem && (
            <div className="vx-ai-quote vx-ai-skill-pin" role="group" aria-label={`Skill for the next message: ${pinnedItem.name}`}>
              <SkillIcon className="w-4 h-4" />
              <span className="vx-ai-quote-text">Using the {pinnedItem.name} skill</span>
              <button type="button" className="vx-ai-pill-x vx-ai-quote-x" onClick={() => pinSkill(null)} aria-label={`Don’t use the ${pinnedItem.name} skill`}>
                <CloseIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {quote && (
            <div className="vx-ai-quote" role="group" aria-label="Quoted from the reply">
              <QuoteIcon className="w-4 h-4" />
              <span className="vx-ai-quote-text">{quote}</span>
              <button type="button" className="vx-ai-pill-x vx-ai-quote-x" onClick={() => setQuote(null)} aria-label="Remove the quote">
                <CloseIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <PendingChips files={tray.files} onRemove={tray.remove} />
        </>
      )}
      onFiles={(fs) => tray.add(fs)}
      hasFiles={tray.files.some((f) => f.status === 'ready')}
      sendBlocked={tray.busy || cannotSee}
      dictation={voice?.dictation ? dictation : undefined}
      onLive={voice?.live && view === 'chat' ? openLive : undefined}
      onSettings={() => setSettings(voice && (voice.dictation || voice.readAloud || voice.live) ? 'voice' : 'chat')}
      image={imagesInfo ? { on: imageMode, maxPrompt: imagesInfo.maxPrompt, onChange: (on) => { setImageMode(on); requestAnimationFrame(() => composer.current?.focus()); } } : undefined}
      research={researchOffered && view !== 'project' ? { on: research, onChange: (on) => { toggleResearch(on); requestAnimationFrame(() => composer.current?.focus()); } } : undefined}
      connectors={connectors}
      skills={skills}
      placeholder={quote ? 'Ask about the quoted part' : undefined}
    />
  );
  const visionChip = cannotSee && (
    <div className="vx-ai-notice" role="alert">
      <span>{pickedModel!.name} can’t see images. Switch to a vision model or Auto?</span>
      <span className="vx-ai-notice-actions">
        {visionModel && <button type="button" className="vx-ai-chip" onClick={() => prefs.set({ model: visionModel.id })}>Use {visionModel.name}</button>}
        <button type="button" className="vx-ai-chip is-primary" onClick={() => prefs.set({ model: 'auto' })}>Use Auto</button>
      </span>
    </div>
  );
  const fileNotice = tray.notice && (
    <div className="vx-ai-notice" role="alert">
      <span>{tray.notice}</span>
      <button type="button" onClick={tray.dismissNotice} aria-label="Dismiss">×</button>
    </div>
  );
  const voiceNoticeText = dictation.notice ?? readNotice;
  const voiceNoticeEl = voiceNoticeText && (
    <div className="vx-ai-notice" role="alert">
      <span>{voiceNoticeText}</span>
      {dictation.notice && dictation.noticeIsMic && (
        <span className="vx-ai-notice-actions">
          <button type="button" className="vx-ai-chip" onClick={() => { dictation.dismiss(); setSettings('voice'); }}>Microphone settings</button>
        </span>
      )}
      <button type="button" onClick={() => { dictation.dismiss(); dismissReadNotice(); }} aria-label="Dismiss">×</button>
    </div>
  );
  const noticeEl = notice && (
    <div className="vx-ai-notice" role="alert">
      <span>{notice.message}</span>
      <button type="button" onClick={() => dispatch({ type: 'dismiss' })} aria-label="Dismiss">×</button>
    </div>
  );
  const footer = <p className="vx-ai-footer">VinaX AI can make mistakes. Messages are sent to AI providers to generate replies.</p>;

  let body: ReactNode;
  const empty = thread.length === 0;
  if (models.isPending) body = <PaneSkeleton kind={view !== 'chat' ? 'cards' : needLoad || !empty ? 'chat' : 'welcome'} />;
  else if (models.isError || !models.data?.configured) body = <Calm title="VinaX AI is unavailable right now" body="Please try again in a little while." action={<button type="button" className="vx-ai-chip" onClick={() => void models.refetch()}>Try again</button>} />;
  else if (!models.data.enabled) body = <Calm title="VinaX AI is taking a break" body="It will be back soon. Your music keeps playing in the meantime." />;
  else if (view === 'settings') {
    body = (
      <Suspense fallback={<PaneSkeleton kind="cards" />}>
        <SettingsArea
          page={settingsPageOf(settingsSection)}
          models={pickerModels}
          groups={models.data?.groups ?? []}
          voice={voice}
          search={!!models.data?.search}
          connectors={!!connectorsInfo?.enabled}
          onShortcuts={() => setShortcuts(true)}
        />
      </Suspense>
    );
  } else if (view === 'chats') {
    body = (
      <Suspense fallback={<PaneSkeleton kind="cards" />}>
        <AllChatsArea />
      </Suspense>
    );
  } else if (view !== 'chat') {
    body = (
      <Suspense fallback={<PaneSkeleton kind="cards" />}>
        <ProjectsArea
          projectId={view === 'project' ? projectPage ?? null : null}
          composer={<>{noticeEl}{voiceNoticeEl}{fileNotice}{visionChip}{composerEl}</>}
        />
      </Suspense>
    );
  } else if (needLoad && conv.isError) body = <Calm title="This chat isn’t available" body="It may have been deleted, or it belongs to another account." action={<button type="button" className="vx-ai-chip" onClick={newChat}>New chat</button>} />;
  else if (needLoad) body = <PaneSkeleton kind="chat" label="Loading the chat" />;
  else if (empty) {
    body = (
      <div className="vx-ai-scroll">
        <div className="vx-ai-column vx-ai-welcome">
          <div className="vx-ai-empty">
            <h2 className="vx-ai-hello">
              {incognito ? <IncognitoIcon className="vx-ai-hello-mark w-8 h-8" /> : <img className="vx-ai-hello-mark" src="/icons/icon.svg" alt="" width={36} height={36} />}
              <span>{incognito ? 'Incognito chat' : greeting(new Date().getHours(), firstName)}</span>
            </h2>
            {incognito && <p className="vx-ai-incognito-note">VinaX AI won’t use or add to its memory of you in this chat. The chat is still saved in your chats.</p>}
          </div>
          {noticeEl}
          {voiceNoticeEl}
          {fileNotice}
          {visionChip}
          {composerEl}
          <div className="vx-ai-starters" role="group" aria-label="Start with">
            {STARTERS.map((s) => (
              <button key={s.label} type="button" className="vx-ai-chip vx-ai-starter" onClick={() => { setDraft(s.text); requestAnimationFrame(() => composer.current?.focus()); }}>
                <s.icon className="w-4 h-4" />
                {s.label}
              </button>
            ))}
            {researchOffered && (
              <button type="button" className={`vx-ai-chip vx-ai-starter${research ? ' is-on' : ''}`} aria-pressed={research} onClick={() => { toggleResearch(!research); requestAnimationFrame(() => composer.current?.focus()); }}>
                <ResearchIcon className="w-4 h-4" />
                Research
              </button>
            )}
          </div>
          {!incognito && <RecentChats />}
          {footer}
        </div>
      </div>
    );
  } else {
    body = (
      <>
        <div className="vx-ai-scroll" ref={scroller} onScroll={onScroll}>
          <div className="vx-ai-column">
            <section className="vx-ai-thread" aria-label="Conversation">
              {thread.map((msg) => (
                // A turn sent or received here rises into place (Motion, slide only so
                // its text is readable at once); an opened chat's history just shows.
                <m.div key={msg.id} className="vx-ai-turn-slot" variants={lift} initial={msg.local && !reducedMotionOn ? 'hidden' : false} animate="shown" custom={msg.role === 'assistant' ? TURN_REPLY_DELAY : 0}>
                  {msg.role === 'user' ? (
                    <UserMessage message={msg} onEdit={conversationId ? edit(msg.parentId, msg.files) : undefined} />
                  ) : (
                    <AssistantMessage
                      message={msg}
                      live={streaming && msg.id === replyId}
                      models={pickerModels}
                      versionOf={versionOf}
                      onOpenArtifact={openArtifact}
                      onFixArtifact={conversationId && !streaming ? fixArtifact : undefined}
                      onRetry={msg.parentId && conversationId ? (choice) => void retryReply(msg.parentId!, choice) : undefined}
                      onContinue={conversationId && !msg.local ? () => void continueReply(msg.id) : undefined}
                      canReadAloud={!!voice?.readAloud}
                      onAnswer={conversationId && !streaming && msg.id === thread[thread.length - 1]?.id ? answerQuestions : undefined}
                    />
                  )}
                </m.div>
              ))}
              {/* The last question has no reply (it was lost on the way, or the tab closed mid-reply): say so and offer Retry. */}
              {!streaming && conversationId && thread.length > 0 && thread[thread.length - 1].role === 'user' && !thread[thread.length - 1].local && (
                <div className="vx-ai-lost" role="status">
                  <p>This reply didn’t arrive.</p>
                  <button type="button" className="vx-ai-chip" onClick={() => void retryReply(thread[thread.length - 1].id)}>
                    <RetryIcon className="w-4 h-4" /> Retry
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
        {showJump && (
          <button type="button" className="vx-ai-jump" onClick={jump} aria-label="Jump to the latest message">
            <ArrowDownIcon className="w-4 h-4" />
          </button>
        )}
        <div className="vx-ai-dock">
          <div className="vx-ai-column">
            {noticeEl}
            {voiceNoticeEl}
            {fileNotice}
            {visionChip}
            {composerEl}
            {footer}
          </div>
        </div>
      </>
    );
  }

  return (
    <div
      className={`vx-ai${sideOpen && wide ? ' has-side' : ''}${dragging ? ' is-dragging' : ''}`}
      data-font={prefs.font !== 'default' ? prefs.font : undefined}
      data-large={prefs.largeText ? 'true' : undefined}
      ref={root}
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
    >
      {wide && !sideOpen && (
        <SideRail onExpand={() => prefs.set({ sidebarCollapsed: false })} onNewChat={newChat} onSettings={() => setSettings('general')} />
      )}
      {sideOpen && (
        <>
          {!wide && <div className="vx-ai-scrim vx-ai-drawer-scrim" aria-hidden onClick={() => setDrawer(false)} />}
          <div
            ref={drawerRef}
            className={wide ? 'vx-ai-side' : 'vx-ai-side is-drawer'}
            {...(wide ? {} : { role: 'dialog', 'aria-modal': true, 'aria-label': 'Chats' })}
            onKeyDown={trapTab}
          >
            <Sidebar drawer={!wide} onNavigate={() => setDrawer(false)} onSettings={() => { setDrawer(false); setSettings('general'); }} onNewChat={newChat} onCollapse={wide ? () => prefs.set({ sidebarCollapsed: true }) : () => setDrawer(false)} />
          </div>
        </>
      )}
      <div className="vx-ai-pane">
        <header className="vx-ai-header">
          {!wide && (
            <button
              ref={menuButton}
              type="button"
              className="vx-ai-icon-btn"
              onClick={() => setDrawer(true)}
              aria-label="Open chats"
              aria-expanded={drawer}
            >
              <MenuIcon className="w-5 h-5" />
            </button>
          )}
          <div className="vx-ai-brand">
            <h1 className={`vx-ai-wordmark${wide ? ' sr-only' : ''}`}>VinaX AI</h1>
            {inProject && (
              <Link to={`/vinaxai/project/${inProject.id}`} className="vx-ai-proj-chip" title={`Project: ${inProject.name}`}>
                <FolderIcon className="w-3.5 h-3.5" />
                <span><span className="sr-only">Project: </span>{inProject.name}</span>
              </Link>
            )}
            {view !== 'chat' ? <span className="vx-ai-title">{view === 'chats' ? 'Chats' : view === 'settings' ? 'Settings' : 'Projects'}</span> : title && <span className="vx-ai-title" title={title}>{title}</span>}
            {incognito && !empty && <span className="vx-ai-incognito-badge"><IncognitoIcon className="w-4 h-4" /> Incognito</span>}
          </div>
          <div className="vx-ai-header-end">
            <NowPlayingPill onAsk={askAbout} />
            {canShare && (
              <button type="button" className="vx-ai-share-btn" onClick={() => setSharing(true)} disabled={streaming} aria-label="Share chat" title="Share chat" aria-haspopup="dialog">
                <ShareIcon className="w-4 h-4" />
                <span aria-hidden>Share</span>
              </button>
            )}
            {empty && !conversationId && !needLoad && (
              <button
                type="button"
                className={`vx-ai-icon-btn${incognito ? ' is-on' : ''}`}
                onClick={() => setIncognito(!incognito)}
                aria-pressed={incognito}
                aria-label="Incognito chat"
                title={incognito ? 'Incognito: this chat won’t use memory' : 'Start an incognito chat (no memory)'}
              >
                <IncognitoIcon className="w-5 h-5" />
              </button>
            )}
            <button type="button" className="vx-ai-icon-btn" onClick={() => setSettings('general')} aria-label="VinaX AI settings" title="Settings">
              <SettingsIcon className="w-5 h-5" />
            </button>
            {!wide && (
              <button type="button" className="vx-ai-icon-btn" onClick={newChat} aria-label="New chat" title="New chat">
                <NewChatIcon className="w-5 h-5" />
              </button>
            )}
          </div>
        </header>
        <div className={`vx-ai-main${empty && view === 'chat' ? ' is-empty' : ''}`}>{body}</div>
      </div>
      {panel.open && (
        <ArtifactPanel versions={versions.get(panel.open.id) ?? []} live={streaming} sheet={!wide} onFix={conversationId ? fixArtifact : undefined} modelOf={(id) => messages[id]?.model?.id ?? null} />
      )}
      {selection && !quote && (
        <button type="button" className="vx-ai-ask-sel" style={{ left: selection.left, top: selection.top }} onClick={askAboutSelection}>
          <QuoteIcon className="w-4 h-4" /> Ask about this
        </button>
      )}
      <div className="sr-only" aria-live="polite">{announce}</div>
      {shortcuts && (
        <Suspense fallback={null}>
          <ShortcutsDialog onClose={() => setShortcuts(false)} />
        </Suspense>
      )}
      {sharing && conversationId && <ShareDialog conversationId={conversationId} title={title} onClose={() => setSharing(false)} />}
    </div>
  );
}
