/**
 * VinaX AI replies — a fenced code block: its language, Wrap and Copy, and
 * highlighting loaded the first time a block needs it (engine/highlight.ts,
 * its own chunk). While the code is still being written the plain current
 * text shows, and colours follow after a short pause.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { CopyIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { copyText } from './copy';

type Highlighter = (code: string, lang: string) => string | null;
let highlighter: Highlighter | null = null;
let loading: Promise<Highlighter | null> | null = null;

function loadHighlighter(): Promise<Highlighter | null> {
  loading ??= import('../../engine/highlight')
    .then((m) => (highlighter = m.highlight))
    .catch(() => {
      loading = null; // the next block tries again
      return null;
    });
  return loading;
}

/** Names people write in a fence, as the highlighter knows them. */
const ALIAS: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', sh: 'bash', zsh: 'bash',
  shell: 'bash', console: 'bash', html: 'xml', svg: 'xml', yml: 'yaml', md: 'markdown', 'c++': 'cpp', 'c#': 'csharp', cs: 'csharp',
  kt: 'kotlin', rb: 'ruby', rs: 'rust', golang: 'go', ps1: 'powershell', tex: 'latex', docker: 'dockerfile',
};
export const highlightLang = (lang: string): string => ALIAS[lang] ?? lang;

export function CodeBlock({ code, lang }: { code: string; lang: string }): ReactNode {
  const t = useT();
  const hl = highlightLang(lang);
  const [lit, setLit] = useState<{ code: string; html: string | null }>(() => ({ code, html: highlighter?.(code, hl) ?? null }));
  const [wrap, setWrap] = useState(false);
  useEffect(() => {
    if (!hl) return;
    let live = true;
    const timer = setTimeout(() => {
      void loadHighlighter().then((h) => { if (live) setLit({ code, html: h ? h(code, hl) : null }); }).catch(() => undefined);
    }, highlighter ? 150 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [code, hl]);
  const html = lit.code === code ? lit.html : null;
  return (
    <div className={`axm-code${wrap ? ' is-wrapped' : ''}`}>
      <div className="axm-code-bar">
        <span className="axm-code-lang">{lang || t('Text')}</span>
        <span className="axm-code-tools">
          <button type="button" className="axm-tool" onClick={() => setWrap((w) => !w)} aria-pressed={wrap} title={t('Wrap long lines')}>
            {t('Wrap')}
          </button>
          <button type="button" className="axm-tool" onClick={() => void copyText(code, 'Code copied')} aria-label={t('Copy code')}>
            <CopyIcon className="ax-ico-sm" /><span>{t('Copy')}</span>
          </button>
        </span>
      </div>
      {/* A scrollable region gets keyboard focus so its overflow can be read. */}
      <pre tabIndex={0} aria-label={lang ? t('{lang} code', { lang }) : t('Code')}>
        {html != null ? <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} /> : <code>{code}</code>}
      </pre>
    </div>
  );
}
