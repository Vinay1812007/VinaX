/**
 * VinaX AI artifacts — one job for the sandbox runner, in a hidden frame of
 * its own (README.md (VinaX AI) "Artifacts"): run Python or JavaScript, or
 * build a Word, Excel or PowerPoint file. Each job gets a fresh frame on the
 * sandbox's origin, framed like a preview (scripts only, no same-origin), so
 * nothing it runs reaches this app; the frame goes when the job ends. Only
 * messages from that frame are read, and only the shapes below.
 */
import { SANDBOX_ORIGIN, READY_MS } from '../../engine/RunnerFrame';
import type { ArtifactType } from '../../engine/artifacts';
import type { OfficeFormat } from './docs';

type RunnerMessage = { source?: string; type?: string; message?: string; text?: string; error?: string | null; format?: string; bytes?: unknown };

/** The largest office file the page accepts back. */
const MAX_FILE = 25 * 1024 * 1024;
/** The largest run output the page keeps. */
export const MAX_OUTPUT = 64 * 1024;

function job<T>(message: Record<string, unknown>, accept: (d: RunnerMessage) => T | undefined, ms: number, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.src = `${SANDBOX_ORIGIN}/`;
    frame.title = 'VinaX AI sandbox';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('data-vx-overlay', '');
    frame.tabIndex = -1;
    frame.className = 'ax-art-jobframe';
    let jobTimer: ReturnType<typeof setTimeout> | undefined;
    const done = (): void => {
      window.removeEventListener('message', onMessage);
      signal?.removeEventListener('abort', onAbort);
      clearTimeout(readyTimer);
      clearTimeout(jobTimer);
      frame.remove();
    };
    const fail = (msg: string): void => { done(); reject(new Error(msg)); };
    const onAbort = (): void => fail('stopped');
    const onMessage = (e: MessageEvent): void => {
      if (e.source !== frame.contentWindow) return;
      const d = e.data as RunnerMessage | null;
      if (!d || d.source !== 'vinax-runner') return;
      if (d.type === 'ready') {
        clearTimeout(readyTimer);
        jobTimer = setTimeout(() => fail('timeout'), ms);
        frame.contentWindow?.postMessage(message, '*');
        return;
      }
      if (d.type === 'error') { fail(String(d.message ?? 'failed').slice(0, 500)); return; }
      let got: T | undefined;
      try { got = accept(d); } catch (err) { fail(err instanceof Error ? err.message : 'failed'); return; }
      if (got !== undefined) { done(); resolve(got); }
    };
    window.addEventListener('message', onMessage);
    signal?.addEventListener('abort', onAbort);
    const readyTimer = setTimeout(() => fail('missing'), READY_MS);
    document.body.appendChild(frame);
  });
}

export interface RunResult { text: string; error: string | null }

/** Run Python (loaded on demand in the sandbox) or JavaScript; resolves with what it printed. */
export function runCode(language: 'python' | 'javascript', content: string, signal?: AbortSignal): Promise<RunResult> {
  return job({ type: 'run', language, content }, (d) => (d.type === 'output'
    ? { text: String(d.text ?? '').slice(0, MAX_OUTPUT), error: d.error ? String(d.error).slice(0, 2_000) : null }
    : undefined), language === 'python' ? 150_000 : 40_000, signal);
}

/** Build the office file for a markdown, csv or slides artifact; resolves with its bytes. */
export function buildOffice(kind: ArtifactType, content: string, title: string, format: OfficeFormat): Promise<ArrayBuffer> {
  return job({ type: 'export', kind, content, title }, (d) => {
    if (d.type !== 'file' || d.format !== format) return undefined;
    if (!(d.bytes instanceof ArrayBuffer) || d.bytes.byteLength === 0 || d.bytes.byteLength > MAX_FILE) throw new Error('bad file');
    return d.bytes;
  }, 60_000);
}
