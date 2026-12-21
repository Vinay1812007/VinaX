/**
 * VinaX AI — a preview in the sandbox runner: a page on its own origin
 * (sandbox.vinaxmusic.online), framed with sandbox="allow-scripts
 * allow-modals" and no allow-same-origin, sent the artifact by postMessage.
 * Nothing it runs can reach this app, its storage or its session. When the
 * runner does not answer (the sandbox site is not set up yet), the panel
 * says so and Code, Copy and Download still work.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from '@/store/toastStore';
import { tr, useT } from '@/i18n';
import type { ArtifactType } from './artifacts';

export const SANDBOX_ORIGIN: string = (import.meta.env.VITE_AI_SANDBOX_ORIGIN as string | undefined) || 'https://sandbox.vinaxmusic.online';
/** How long the runner has to say it is ready. */
export const READY_MS = 8_000;

/**
 * Open an artifact in a tab of its own, on the sandbox's origin (never this
 * app's): the runner page opens, says it is ready, gets the artifact by
 * postMessage, then cuts its link back to this tab before running it.
 */
export function openInNewTab(kind: ArtifactType, content: string, title: string): void {
  const tab = window.open(`${SANDBOX_ORIGIN}/`, '_blank');
  if (!tab) {
    toast(tr('Allow pop-ups for VinaX to open it in a new tab'));
    return;
  }
  const done = (): void => { window.removeEventListener('message', onMessage); clearTimeout(timer); };
  const onMessage = (e: MessageEvent): void => {
    if (e.source !== tab) return;
    const d = e.data as { source?: string; type?: string } | null;
    if (!d || d.source !== 'vinax-runner' || d.type !== 'ready') return;
    done();
    tab.postMessage({ type: 'render', kind, content, title, theme: theme() }, SANDBOX_ORIGIN);
  };
  window.addEventListener('message', onMessage);
  const timer = setTimeout(done, 30_000);
}

const theme = (): 'dark' | 'light' => (document.documentElement.classList.contains('light') ? 'light' : 'dark');

/**
 * `onFix`: offered with a failed preview ("Fix it"), it asks VinaX AI for a corrected version.
 * `reload`: a new number starts the preview again from a blank page (the panel's Refresh).
 */
export function RunnerFrame({ kind, content, title, onFix, reload = 0 }: { kind: ArtifactType; content: string; title: string; onFix?(error: string): void; reload?: number }): ReactNode {
  return <Runner key={reload} kind={kind} content={content} title={title} onFix={onFix} />;
}

function Runner({ kind, content, title, onFix }: { kind: ArtifactType; content: string; title: string; onFix?(error: string): void }): ReactNode {
  const t = useT();
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [error, setError] = useState<string | null>(null);
  /** The runner has drawn it (or failed): until then a quiet "Loading preview…" sits over the frame. */
  const [drawn, setDrawn] = useState(false);
  /** The device has no WebGL: that message stays (the page's own errors follow from it), and Fix isn't offered. */
  const noGl = useRef(false);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      // The runner's origin is opaque ("null") inside the sandbox: trust the frame, not the origin.
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as { source?: string; type?: string; message?: string; code?: string } | null;
      if (!d || d.source !== 'vinax-runner') return;
      if (d.type === 'ready') setState('ready');
      else if (d.type === 'error' && d.code === 'nogl') { noGl.current = true; setError(tr('This device can’t show 3D. Turn on hardware acceleration in your browser, or try another browser or device.')); setDrawn(true); }
      else if (d.type === 'error') { if (!noGl.current) setError(String(d.message ?? tr('The preview failed.')).slice(0, 300)); setDrawn(true); }
      else if (d.type === 'rendered') { setError(null); setDrawn(true); }
    };
    window.addEventListener('message', onMessage);
    const timer = setTimeout(() => setState((s) => (s === 'loading' ? 'missing' : s)), READY_MS);
    return () => { window.removeEventListener('message', onMessage); clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (state !== 'ready') return;
    setError(null);
    setDrawn(false);
    frame.current?.contentWindow?.postMessage({ type: 'render', kind, content, theme: theme() }, '*');
  }, [state, kind, content]);

  return (
    <div className={`ax-art-runner${error ? ' has-error' : ''}`} aria-busy={state === 'loading' || (state === 'ready' && !drawn)}>
      {state === 'missing' ? (
        <div className="ax-art-runner-missing" role="status">
          <p>{t('Preview isn’t available right now.')}</p>
          <p className="ax-art-runner-sub">{t('Code, Copy and Download still work.')}</p>
        </div>
      ) : (
        <iframe
          ref={frame}
          className="ax-art-runner-frame"
          src={`${SANDBOX_ORIGIN}/`}
          title={t('Preview: {title}', { title })}
          sandbox="allow-scripts allow-modals"
          referrerPolicy="no-referrer"
          allow=""
        />
      )}
      {state !== 'missing' && !drawn && (
        <div className="ax-art-runner-loading" role="status">
          <span className="ax-art-runner-spin" aria-hidden />
          <span>{t('Loading preview…')}</span>
        </div>
      )}
      {error && (
        <div className="ax-art-runner-error" role="alert">
          <div className="ax-art-runner-error-row">
            <p>{error.split('\n')[0]}</p>
            {onFix && !noGl.current && <button type="button" className="ax-chip is-primary" onClick={() => onFix(error)}>{t('Fix it')}</button>}
          </div>
          {error.includes('\n') && (
            <details>
              <summary>{t('Details')}</summary>
              <pre>{error.slice(error.indexOf('\n') + 1).trim()}</pre>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
