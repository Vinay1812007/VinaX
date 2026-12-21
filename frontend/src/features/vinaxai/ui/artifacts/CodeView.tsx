/**
 * VinaX AI artifacts — an artifact's source with line numbers, highlighted
 * once it is finished (the highlighter is its own chunk, loaded on first
 * use; while a reply is still writing, or if the chunk fails, the code
 * shows as plain text). The highlighter escapes the code itself, so its
 * output is safe to insert.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useT } from '@/i18n';
import { highlightLang, loadHighlighter } from '../../engine/highlightLoader';

export function CodeView({ code, language, live }: { code: string; language: string; live: boolean }): ReactNode {
  const t = useT();
  const [html, setHtml] = useState<{ code: string; html: string } | null>(null);
  useEffect(() => {
    if (live || !language) return;
    let on = true;
    void loadHighlighter().then((hl) => {
      const out = hl?.(code, highlightLang(language)) ?? null;
      if (on && out != null) setHtml({ code, html: out });
    }).catch(() => { /* plain text stays */ });
    return () => { on = false; };
  }, [code, language, live]);
  const lines = code.split('\n').length;
  const shown = html && html.code === code ? html.html : null;
  return (
    <div className="ax-art-code" tabIndex={0} role="region" aria-label={t('Code')}>
      <pre className="ax-art-gutter" aria-hidden="true">{Array.from({ length: lines }, (_, i) => i + 1).join('\n')}</pre>
      {shown != null
        ? <pre className="ax-art-src hljs"><code dangerouslySetInnerHTML={{ __html: shown }} /></pre>
        : <pre className="ax-art-src"><code>{code}</code></pre>}
    </div>
  );
}
