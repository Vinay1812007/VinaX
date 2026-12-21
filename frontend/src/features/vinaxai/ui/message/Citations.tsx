/**
 * VinaX AI replies — what a reply found on the web: the numbered chips in
 * its text (hover, focus or a long press shows the source; a click opens
 * it) and the Sources row under the reply. A search provider's own
 * suggestions, when it sends them, show in a sandboxed frame (its terms
 * require them to be shown).
 */
import { useId, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/i18n';
import type { Source, SourcesInfo } from '../../engine/types';
import { webUrl } from './safeUrl';

const monogram = (site: string): string => (site.replace(/^www\./, '')[0] ?? '?').toUpperCase();

export function CitationChip({ source }: { source: Source }): ReactNode {
  const t = useT();
  const [open, setOpen] = useState(false);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const tipId = useId();
  // Only a web address opens; anything else shows the number without a link.
  const href = webUrl(source.url);
  if (!href) return <span className="axm-cite-wrap"><span className="axm-cite" title={source.title}>{source.n}</span></span>;
  return (
    <span className="axm-cite-wrap" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <a
        className="axm-cite"
        href={href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        aria-label={t('Source {n}: {title}, {site}', { n: source.n, title: source.title, site: source.site })}
        aria-describedby={open ? tipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
        onTouchStart={() => {
          held.current = false;
          press.current = setTimeout(() => { held.current = true; setOpen(true); }, 450);
        }}
        onTouchEnd={() => { if (press.current) clearTimeout(press.current); }}
        onClick={(e) => {
          // A long press shows the source instead of opening it.
          if (held.current) { e.preventDefault(); held.current = false; }
        }}
        onContextMenu={(e) => { if (held.current) e.preventDefault(); }}
      >
        {source.n}
      </a>
      {open && (
        <span role="tooltip" id={tipId} className="axm-cite-tip">
          <span className="axm-cite-tip-title">{source.title}</span>
          <span className="axm-cite-tip-site">{source.site}</span>
          {source.snippet && <span className="axm-cite-tip-snip">{source.snippet}</span>}
        </span>
      )}
    </span>
  );
}

export function SourcesRow({ sources }: { sources: SourcesInfo }): ReactNode {
  const t = useT();
  const [all, setAll] = useState(false);
  if (!sources.items.length) return null;
  const FIRST = 4;
  const shown = all ? sources.items : sources.items.slice(0, FIRST);
  return (
    <section className="axm-sources" aria-label={t('Sources')}>
      <h3 className="axm-sources-h">{t('Sources')}</h3>
      <ol className="axm-sources-list">
        {shown.map((s) => {
          const href = webUrl(s.url);
          const inner = (
            <>
              <span className="axm-source-mono" aria-hidden="true">{monogram(s.site)}</span>
              <span className="axm-source-text">
                <span className="axm-source-title">{s.n}. {s.title}</span>
                <span className="axm-source-site">{s.site}</span>
              </span>
            </>
          );
          return (
            <li key={s.n}>
              {href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="axm-source">{inner}</a> : <span className="axm-source">{inner}</span>}
            </li>
          );
        })}
      </ol>
      {sources.items.length > FIRST && (
        <button type="button" className="axm-link-btn" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? t('Show fewer') : t('Show all {n} sources', { n: sources.items.length })}
        </button>
      )}
      {sources.entryPointHtml && (
        <iframe
          className="axm-suggest"
          title={t('Search suggestions')}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          srcDoc={`<!doctype html><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;background:transparent;overflow-x:auto}</style>${sources.entryPointHtml}`}
        />
      )}
    </section>
  );
}
