/**
 * VinaX AI artifacts — the panel (README.md (VinaX AI) "Artifacts"): one
 * artifact with its versions, Preview and Code, Copy, Download (and the
 * office file for documents, tables and slides), Share, Open in a new tab
 * and Close. Pages, pictures, diagrams and apps preview in the sandbox
 * runner; documents, tables and slides are drawn by the page itself. Python
 * and JavaScript run in the sandbox, and what they print can go to the chat.
 * Its own chunk: loaded the first time an artifact opens.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronRightIcon, CopyIcon, DownloadIcon, ExpandIcon, PlayIcon, ShareIcon, StopIcon, XIcon } from '../aiIcons';
import { useT } from '@/i18n';
import { toast } from '@/store/toastStore';
import { codeLanguage, downloadName, hasPreview, runsInSandbox, type Artifact } from '../../engine/artifacts';
import { openInNewTab, RunnerFrame } from '../../engine/RunnerFrame';
import { CodeView } from './CodeView';
import { useStickToBottom } from '../useStickToBottom';
import { officeFile, officeName, parseCsv, runnable, saveFile, splitSlides } from './docs';
import { MiniMarkdown } from './MiniMarkdown';
import { useKindLabel } from './ArtifactCard';
import type { PanelTab } from './panelStore';
import { buildOffice, runCode, type RunResult } from './sandboxClient';
import '@/styles/pages/vinaxai-artifacts.css';

export interface PanelVersion { messageId: string; artifact: Artifact }

export interface ArtifactPanelProps {
  versions: readonly PanelVersion[];
  index: number;
  onPick(index: number): void;
  tab: PanelTab;
  onTab(tab: PanelTab): void;
  onClose(): void;
  /** The chat it belongs to: Share copies a link that opens it with this artifact. */
  conversationId: string | null;
  /** Asks the model that wrote it to fix a failed preview (absent where nothing can be sent). */
  onFix?(v: PanelVersion, error: string): void;
  /** Sends what a run printed to the chat (absent where nothing can be sent). */
  onSendOutput?(v: PanelVersion, output: string): void;
  /** A reply is being written: sending waits. */
  busy?: boolean;
  /** More header actions (the gallery's Open chat). */
  extra?: ReactNode;
}

/** The address Share copies: the chat, opening on this artifact. */
export const shareLink = (origin: string, conversationId: string, artifactId: string): string =>
  `${origin}/vinaxai/c/${encodeURIComponent(conversationId)}?a=${encodeURIComponent(artifactId)}`;

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

const MAX_ROWS = 500;

function CsvTable({ content, title }: { content: string; title: string }): ReactNode {
  const t = useT();
  const rows = parseCsv(content);
  if (!rows.length) return <p className="ax-art-empty">{t('This table is empty.')}</p>;
  const [head, ...body] = rows;
  const width = Math.max(...rows.map((r) => r.length));
  return (
    <div className="ax-art-tablewrap is-sheet" tabIndex={0} role="region" aria-label={title}>
      <table className="ax-art-table">
        <thead><tr>{Array.from({ length: width }, (_, i) => <th key={i} scope="col">{head[i] ?? ''}</th>)}</tr></thead>
        <tbody>{body.slice(0, MAX_ROWS).map((r, i) => <tr key={i}>{Array.from({ length: width }, (_, j) => <td key={j}>{r[j] ?? ''}</td>)}</tr>)}</tbody>
      </table>
      {body.length > MAX_ROWS && <p className="ax-art-note">{t('Showing the first {n} rows. Download the file for all of them.', { n: MAX_ROWS })}</p>}
    </div>
  );
}

function SlideViewer({ content }: { content: string }): ReactNode {
  const t = useT();
  const slides = splitSlides(content);
  const [at, setAt] = useState(0);
  const i = Math.min(at, Math.max(0, slides.length - 1));
  if (!slides.length) return <p className="ax-art-empty">{t('These slides are empty.')}</p>;
  const go = (d: number) => setAt(Math.max(0, Math.min(slides.length - 1, i + d)));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
  };
  return (
    <div className="ax-art-slides">
      <div className="ax-art-slide" tabIndex={0} role="region" aria-roledescription={t('slide')} aria-label={t('Slide {n} of {total}', { n: i + 1, total: slides.length })} onKeyDown={onKey}>
        <MiniMarkdown text={slides[i]} className="ax-art-doc is-slide" />
      </div>
      <div className="ax-art-slidebar">
        <button type="button" className="ax-icon-btn" onClick={() => go(-1)} disabled={i === 0} aria-label={t('Previous slide')}><ChevronRightIcon className="ax-ico ax-flip" /></button>
        <span className="ax-art-count" aria-live="polite">{t('{n} of {total}', { n: i + 1, total: slides.length })}</span>
        <button type="button" className="ax-icon-btn" onClick={() => go(1)} disabled={i === slides.length - 1} aria-label={t('Next slide')}><ChevronRightIcon className="ax-ico" /></button>
      </div>
    </div>
  );
}

type Run = { state: 'idle' } | { state: 'running' } | ({ state: 'done' } & RunResult);

function RunOutput({ run, onSend, onClear, busy }: { run: Run; onSend?: () => void; onClear(): void; busy?: boolean }): ReactNode {
  const t = useT();
  if (run.state === 'idle') return null;
  return (
    <section className="ax-art-output" aria-label={t('Output')}>
      <div className="ax-art-output-head">
        <h3 className="ax-art-output-title">{t('Output')}</h3>
        <span role="status" className="ax-art-output-status">{run.state === 'running' ? t('Running…') : run.error ? t('Finished with an error') : t('Finished')}</span>
        {run.state === 'done' && onSend && (
          <button type="button" className="ax-chip" onClick={onSend} disabled={busy}>{t('Send output to chat')}</button>
        )}
        {run.state === 'done' && <button type="button" className="ax-chip" onClick={onClear}>{t('Clear')}</button>}
      </div>
      {run.state === 'done' && (
        <pre className="ax-art-output-text" tabIndex={0}>
          {run.text || (!run.error ? t('Nothing was printed.') : '')}
          {run.error && <span className="ax-art-output-error">{(run.text ? '\n' : '') + run.error}</span>}
        </pre>
      )}
    </section>
  );
}

/** A run's error in words: a stopped run, a slow one, a missing sandbox, or the language's own message. */
function runError(e: unknown, t: (k: string) => string): string {
  const m = e instanceof Error ? e.message : '';
  if (m === 'missing') return t('Running code needs the sandbox, which isn’t available right now.');
  if (m === 'timeout') return t('The code took too long and was stopped.');
  if (m === 'stopped') return t('Stopped');
  return m || t('The code couldn’t run.');
}

export default function ArtifactPanel(p: ArtifactPanelProps): ReactNode {
  const t = useT();
  const kindLabel = useKindLabel();
  const v = p.versions[Math.max(0, Math.min(p.index, p.versions.length - 1))];
  const a = v.artifact;
  const previewable = hasPreview(a.type);
  const tab: PanelTab = previewable ? p.tab : 'code';
  const office = officeFile(a.type);
  const lang = runnable(a);
  const tabsId = useId();
  // Code being written: the view follows its end until the person scrolls up.
  const follow = useStickToBottom(a.content.length, tab === 'code' && a.incomplete);
  const [reload, setReload] = useState(0);
  const [making, setMaking] = useState(false);
  const [run, setRun] = useState<Run>({ state: 'idle' });
  const stop = useRef<AbortController | null>(null);
  // Another artifact or version starts with no output; leaving stops a run.
  useEffect(() => {
    const running = stop.current;
    stop.current = null;
    running?.abort();
    setRun({ state: 'idle' });
  }, [a.id, v.messageId]);
  useEffect(() => () => stop.current?.abort(), []);

  const doCopy = async () => toast(await copy(a.content) ? t('Copied') : t('Couldn’t copy. Select the code and copy it instead.'));
  const doDownload = () => { const { name, mime } = downloadName(a); saveFile(a.content, name, mime); };
  const doOffice = async () => {
    if (!office || making) return;
    setMaking(true);
    try { saveFile(await buildOffice(a.type, a.content, a.title, office.format), officeName(a, office.format), office.mime); }
    catch { toast(t('That file couldn’t be made. Try again in a moment.')); }
    finally { setMaking(false); }
  };
  const doShare = async () => {
    if (!p.conversationId) return;
    toast(await copy(shareLink(window.location.origin, p.conversationId, a.id)) ? t('Link copied') : t('Couldn’t copy the link'));
  };
  const doRun = async () => {
    if (!lang) return;
    stop.current?.abort();
    const ctl = new AbortController();
    stop.current = ctl;
    setRun({ state: 'running' });
    try { const r = await runCode(lang, a.content, ctl.signal); if (!ctl.signal.aborted) setRun({ state: 'done', ...r }); }
    catch (e) { if (stop.current === ctl) setRun({ state: 'done', text: '', error: runError(e, t) }); }
  };
  const output = run.state === 'done' ? [run.text, run.error].filter(Boolean).join('\n') : '';

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const next: PanelTab = e.key === 'Home' ? 'preview' : e.key === 'End' ? 'code' : tab === 'preview' ? 'code' : 'preview';
    p.onTab(next);
    document.getElementById(`${tabsId}-${next}`)?.focus();
  };

  let body: ReactNode;
  if (tab === 'code') {
    body = (
      <>
        {lang && (
          <div className="ax-art-runbar">
            {run.state === 'running'
              ? <button type="button" className="ax-chip" onClick={() => { stop.current?.abort(); }}><StopIcon className="ax-ico-xs" />{t('Stop')}</button>
              : <button type="button" className="ax-chip is-primary" onClick={() => void doRun()} disabled={a.incomplete}><PlayIcon className="ax-ico-xs" />{t('Run code')}</button>}
            <span className="ax-art-runnote">{lang === 'python' ? t('Python runs in a sandbox on this device.') : t('JavaScript runs in a sandbox on this device.')}</span>
          </div>
        )}
        <CodeView code={a.content} language={codeLanguage(a)} live={a.incomplete} />
        <RunOutput run={run} busy={p.busy} onClear={() => setRun({ state: 'idle' })} onSend={p.onSendOutput ? () => p.onSendOutput!(v, output) : undefined} />
      </>
    );
  } else if (a.incomplete) {
    body = <div className="ax-art-wait" role="status"><span className="ax-art-spin" aria-hidden="true" />{t('Writing…')}</div>;
  } else if (runsInSandbox(a.type)) {
    body = <RunnerFrame kind={a.type} content={a.content} title={a.title} reload={reload} onFix={p.onFix && !p.busy ? (err) => p.onFix!(v, err) : undefined} />;
  } else if (a.type === 'csv') {
    body = <CsvTable content={a.content} title={a.title} />;
  } else if (a.type === 'slides') {
    body = <SlideViewer key={`${a.id}:${v.messageId}`} content={a.content} />;
  } else {
    body = <MiniMarkdown text={a.content} />;
  }

  return (
    <div className="ax-art-panel">
      <header className="ax-art-head">
        <div className="ax-art-titles">
          <h2 className="ax-art-title">{a.title}</h2>
          <p className="ax-art-kind">{kindLabel(a)}</p>
        </div>
        <button type="button" className="ax-icon-btn" onClick={p.onClose} aria-label={t('Close')}><XIcon className="ax-ico" /></button>
      </header>
      <div className="ax-art-bar">
        {previewable && (
          <div className="ax-art-tabs" role="tablist" aria-label={t('View')}>
            {(['preview', 'code'] as const).map((k) => (
              <button
                key={k} id={`${tabsId}-${k}`} type="button" role="tab"
                className="ax-art-tab" aria-selected={tab === k} aria-controls={`${tabsId}-body`} tabIndex={tab === k ? 0 : -1}
                onClick={() => p.onTab(k)} onKeyDown={onTabKey}
              >{k === 'preview' ? t('Preview') : t('Code')}</button>
            ))}
          </div>
        )}
        {p.versions.length > 1 && (
          <div className="ax-art-versions">
            <button type="button" className="ax-icon-btn" onClick={() => p.onPick(p.index - 1)} disabled={p.index <= 0} aria-label={t('Previous version')}><ChevronRightIcon className="ax-ico-sm ax-flip" /></button>
            <select className="ax-art-select" value={p.index} onChange={(e) => p.onPick(Number(e.target.value))} aria-label={t('Version')}>
              {p.versions.map((_, i) => <option key={i} value={i}>{t('Version {n} of {total}', { n: i + 1, total: p.versions.length })}</option>)}
            </select>
            <button type="button" className="ax-icon-btn" onClick={() => p.onPick(p.index + 1)} disabled={p.index >= p.versions.length - 1} aria-label={t('Next version')}><ChevronRightIcon className="ax-ico-sm" /></button>
          </div>
        )}
        <span className="ax-grow" />
        <div className="ax-art-actions">
          {p.extra}
          <button type="button" className="ax-icon-btn" onClick={() => void doCopy()} aria-label={t('Copy')} disabled={a.incomplete}><CopyIcon className="ax-ico-sm" /></button>
          <button type="button" className="ax-icon-btn" onClick={doDownload} aria-label={t('Download {name}', { name: downloadName(a).name })} disabled={a.incomplete}><DownloadIcon className="ax-ico-sm" /></button>
          {office && (
            <button type="button" className="ax-chip ax-art-office" onClick={() => void doOffice()} aria-busy={making} disabled={a.incomplete || making}>
              <DownloadIcon className="ax-ico-xs" /><span className="sr-only">{t(office.label)}</span><span aria-hidden="true">.{office.format}</span>
            </button>
          )}
          {p.conversationId && <button type="button" className="ax-icon-btn" onClick={() => void doShare()} aria-label={t('Copy link')}><ShareIcon className="ax-ico-sm" /></button>}
          {previewable && (
            <button type="button" className="ax-icon-btn" onClick={() => openInNewTab(a.type, a.content, a.title)} aria-label={t('Open in a new tab')} disabled={a.incomplete}><ExpandIcon className="ax-ico-sm" /></button>
          )}
          {runsInSandbox(a.type) && tab === 'preview' && (
            <button type="button" className="ax-chip ax-art-reload" onClick={() => setReload((n) => n + 1)} disabled={a.incomplete}>{t('Reload')}</button>
          )}
        </div>
      </div>
      <div ref={follow.ref} id={`${tabsId}-body`} className={`ax-art-body is-${tab} is-${a.type}`} role={previewable ? 'tabpanel' : undefined} aria-labelledby={previewable ? `${tabsId}-${tab}` : undefined}>
        {body}
      </div>
    </div>
  );
}
