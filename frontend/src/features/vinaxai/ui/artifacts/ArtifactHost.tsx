/**
 * VinaX AI artifacts — where the panel lives (README.md (VinaX AI)
 * "Artifacts"). On wide screens it is a column beside the chat that you can
 * resize (the width stays on this device); below 1024px it is a full-screen
 * sheet. ArtifactHost wraps the chat: it knows every artifact in the thread
 * (for the cards' version numbers), opens the panel on the one a link names
 * (`/vinaxai/c/<id>?a=<artifactId>`), and, on wide screens, opens it once on
 * an artifact a reply starts writing, follows it, then shows its preview.
 */
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useT } from '@/i18n';
import { artifactsOf, hasPreview, mayHaveArtifacts, type Artifact } from '../../engine/artifacts';
import { pathTo } from '../../engine/chatState';
import { selectBranch, sendMessage, useChatStore } from '../../engine/store';
import type { ChatMessage } from '../../engine/types';
import { ArtifactVersions, type Versions } from './ArtifactCard';
import type { ArtifactPanelProps, PanelVersion } from './ArtifactPanel';
import { clampWidth, MIN_WIDTH, pickVersion, savedWidth, saveWidth, usePanel } from './panelStore';
import '@/styles/pages/vinaxai-artifacts.css';

const ArtifactPanel = lazy(() => import('./ArtifactPanel'));

/** A reply's artifacts, parsed once per version of the message (messages are replaced, never changed). */
const parsed = new WeakMap<ChatMessage, Artifact[]>();
function artifactsIn(m: ChatMessage): Artifact[] {
  let a = parsed.get(m);
  if (!a) { a = mayHaveArtifacts(m.text) ? artifactsOf(m.text) : []; parsed.set(m, a); }
  return a;
}

/** Every artifact in the thread, by id, oldest version first. */
export function threadVersions(thread: readonly ChatMessage[]): Versions {
  const out: Versions = new Map();
  for (const m of thread) {
    if (m.role !== 'assistant') continue;
    for (const artifact of artifactsIn(m)) out.set(artifact.id, [...(out.get(artifact.id) ?? []), { messageId: m.id, artifact }]);
  }
  return out;
}

const KEY_STEP = 32;

/** The column (wide) or the sheet (below 1024px) the panel sits in. */
export function ArtifactDock({ wide, label, onClose, children }: { wide: boolean; label: string; onClose(): void; children: ReactNode }): ReactNode {
  const t = useT();
  const col = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState(0);
  const [width, setWidth] = useState(0);
  useFocusTrap(sheet, !wide, onClose);
  useDismissOnBack(!wide, onClose);
  useLayoutEffect(() => {
    if (!wide) return;
    const parent = col.current?.parentElement;
    if (!parent) return;
    const measure = () => {
      const s = parent.clientWidth;
      setSpace(s);
      setWidth((w) => (w ? clampWidth(w, s) : savedWidth(s)));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(parent);
    return () => ro?.disconnect();
  }, [wide]);
  // Escape closes the column too, when focus is inside it.
  const onColKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose(); } };

  const drag = useRef<{ right: number } | null>(null);
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = col.current?.getBoundingClientRect();
    if (!rect) return;
    drag.current = { right: rect.right };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => { if (drag.current) setWidth(clampWidth(drag.current.right - e.clientX, space)); };
  const onUp = () => { if (drag.current) { drag.current = null; saveWidth(width); } };
  const onSepKey = (e: KeyboardEvent) => {
    const max = clampWidth(Infinity, space);
    const next = e.key === 'ArrowLeft' ? width + KEY_STEP : e.key === 'ArrowRight' ? width - KEY_STEP : e.key === 'Home' ? MIN_WIDTH : e.key === 'End' ? max : null;
    if (next == null) return;
    e.preventDefault();
    const w = clampWidth(next, space);
    setWidth(w);
    saveWidth(w);
  };

  if (!wide) {
    return createPortal(
      <div ref={sheet} className="ax-art-sheet" role="dialog" aria-modal="true" aria-label={label}>{children}</div>,
      document.body,
    );
  }
  return (
    <aside ref={col} className="ax-art-col" style={width ? { width } : undefined} aria-label={label} onKeyDown={onColKey}>
      <div
        className="ax-art-resize" role="separator" aria-orientation="vertical" tabIndex={0}
        aria-label={t('Resize the panel')} aria-valuemin={MIN_WIDTH} aria-valuemax={clampWidth(Infinity, space)} aria-valuenow={width}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onSepKey}
      />
      {children}
    </aside>
  );
}

export function PanelLoading(): ReactNode {
  const t = useT();
  return <div className="ax-art-wait" role="status"><span className="ax-art-spin" aria-hidden="true" />{t('Loading')}</div>;
}

/** The panel in its column or sheet, loading its chunk on first use. */
export function DockedPanel({ wide, ...props }: ArtifactPanelProps & { wide: boolean }): ReactNode {
  const t = useT();
  const v = props.versions[props.index];
  if (!v) return null;
  return (
    <ArtifactDock wide={wide} label={t('Artifact: {title}', { title: v.artifact.title })} onClose={props.onClose}>
      <Suspense fallback={<PanelLoading />}><ArtifactPanel {...props} /></Suspense>
    </ArtifactDock>
  );
}

export function ArtifactHost({ wide, children }: { wide: boolean; children: ReactNode }): ReactNode {
  const t = useT();
  const messages = useChatStore((s) => s.messages);
  const leafId = useChatStore((s) => s.leafId);
  const streaming = useChatStore((s) => s.streaming);
  const replyId = useChatStore((s) => s.replyId);
  const finished = useChatStore((s) => s.finished);
  const conversationId = useChatStore((s) => s.conversationId);
  const versions = useMemo(() => threadVersions(pathTo(messages, leafId)), [messages, leafId]);
  const open = usePanel((s) => s.open);
  const tab = usePanel((s) => s.tab);
  const show = usePanel((s) => s.show);
  const setTab = usePanel((s) => s.setTab);
  const close = usePanel((s) => s.close);

  // Another chat closes the panel.
  const shownChat = useRef(conversationId);
  useEffect(() => {
    if (shownChat.current && conversationId !== shownChat.current) close();
    shownChat.current = conversationId;
  }, [conversationId, close]);
  useEffect(() => () => close(), [close]);

  // A link names an artifact (?a=, and the gallery's ?m= for its version): open it once the chat is here.
  const [params] = useSearchParams();
  const wantA = params.get('a');
  const wantM = params.get('m');
  const linked = useRef('');
  useEffect(() => {
    if (!wantA || !conversationId) return;
    const key = `${conversationId}:${wantA}:${wantM ?? ''}`;
    if (linked.current === key) return;
    // The reply it names is on another branch (an older version of a message): show that branch first.
    const st = useChatStore.getState();
    if (wantM && st.messages[wantM] && !pathTo(st.messages, st.leafId).some((m) => m.id === wantM)) {
      if (!st.streaming) selectBranch(wantM);
      return;
    }
    const list = versions.get(wantA);
    if (!list?.length) return;
    linked.current = key;
    const at = pickVersion(list, wantM);
    show(wantA, list[at].messageId, { tab: hasPreview(list[at].artifact.type) ? 'preview' : 'code' });
    // Bring the reply that wrote it into view.
    const id = list[at].messageId;
    requestAnimationFrame(() => {
      const el = [...document.querySelectorAll<HTMLElement>('[data-message-id]')].find((n) => n.dataset.messageId === id);
      el?.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  }, [wantA, wantM, conversationId, versions, show]);

  // A reply writing an artifact (wide screens): open on it once, follow it, then show its preview.
  const reply = streaming && replyId ? messages[replyId] : undefined;
  const writing = reply ? artifactsIn(reply) : null;
  const streamKey = `s${finished}`;
  const opened = useRef('');
  useEffect(() => {
    if (!wide || !reply || !writing?.length) return;
    const last = writing[writing.length - 1];
    const st = usePanel.getState();
    if (opened.current !== streamKey) {
      opened.current = streamKey;
      st.show(last.id, reply.id, { tab: last.incomplete || !hasPreview(last.type) ? 'code' : 'preview', follow: streamKey });
      return;
    }
    if (st.follow !== streamKey) return;
    if (st.open?.id !== last.id) st.show(last.id, reply.id, { tab: last.incomplete || !hasPreview(last.type) ? 'code' : 'preview', follow: streamKey });
    else if (!last.incomplete && st.tab === 'code' && hasPreview(last.type)) st.setTab('preview');
  }, [wide, reply, writing, streamKey]);
  // A reply that arrived all at once (never seen mid-stream) opens on its last artifact when it finishes.
  const seenFinished = useRef(finished);
  useEffect(() => {
    if (finished === seenFinished.current) return;
    const key = `s${seenFinished.current}`;
    seenFinished.current = finished;
    if (!wide || opened.current === key || !replyId) return;
    const m = useChatStore.getState().messages[replyId];
    const arts = m && m.role === 'assistant' ? artifactsIn(m) : [];
    const last = arts[arts.length - 1];
    if (!last) return;
    opened.current = key;
    show(last.id, m.id, { tab: last.incomplete || !hasPreview(last.type) ? 'code' : 'preview' });
  }, [finished, wide, replyId, show]);
  useEffect(() => {
    if (streaming) return;
    const st = usePanel.getState();
    if (!st.follow) return;
    const list = st.open ? versions.get(st.open.id) : undefined;
    const v = list?.[pickVersion(list, null)];
    usePanel.setState({ follow: null, ...(v && hasPreview(v.artifact.type) ? { tab: 'preview' as const } : {}) });
  }, [streaming, versions]);

  const list = open ? versions.get(open.id) : undefined;
  const index = list ? pickVersion(list, open!.messageId) : -1;
  const onPick = useCallback((i: number) => { if (list?.[i]) show(list[i].artifact.id, list[i].messageId, { tab: usePanel.getState().tab }); }, [list, show]);
  // Fix it and Send output go to this chat, asking the model that wrote the artifact.
  const choiceFor = (messageId: string) => {
    const model = useChatStore.getState().messages[messageId]?.model;
    return model ? { mode: 'model' as const, model: model.id } : undefined;
  };
  const onFix = (v: PanelVersion, error: string) => {
    void sendMessage(`${t('The preview of “{title}” shows this error. Please fix it.', { title: v.artifact.title })}\n\n${error.slice(0, 600)}`, { choice: choiceFor(v.messageId) });
  };
  const onSendOutput = (v: PanelVersion, output: string) => {
    void sendMessage(`${t('Here is what “{title}” printed:', { title: v.artifact.title })}\n\n\`\`\`output\n${output.slice(0, 8_000)}\n\`\`\``, { choice: choiceFor(v.messageId) });
  };

  return (
    <ArtifactVersions.Provider value={versions}>
      <div className={`ax-art-split${list && wide ? ' has-panel' : ''}`}>
        <div className="ax-art-main">{children}</div>
        {list && index >= 0 && (
          <DockedPanel
            wide={wide} versions={list} index={index} onPick={onPick} tab={tab} onTab={setTab} onClose={close}
            conversationId={conversationId} onFix={onFix} onSendOutput={onSendOutput} busy={streaming}
          />
        )}
      </div>
    </ArtifactVersions.Provider>
  );
}
