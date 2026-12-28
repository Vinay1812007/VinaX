/**
 * 2026-12-07 — the A–Z browse pages (/songs/, /songs/a, /albums/…, /artists/…)
 * and, since 2026-12-28, the collection pages (/telugu-songs-2017,
 * /composer/…, constants/collections.ts) inside the app. The build writes them
 * as static pages (src/seo/azindex.ts, src/seo/collections.ts)
 * from the pages it built, so the app has nothing to compute: it shows the
 * page's own text, the one the server sent with this URL (a page load) or
 * the static file fetched for it (a link inside the app). Links stay inside
 * the app.
 */
import { isAppPath } from '@/utils/appPath';
import { useEffect, useState, type MouseEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { normPath, serverPageFor } from '@/services/seo/serverPage';
import { EmptyState } from '@/components/States';
import { ListSkeleton } from '@/components/Skeletons';
import '@/styles/pages/secondary.css';

type State = { status: 'loading' } | { status: 'ready'; html: string; title: string } | { status: 'missing' };

const titleOf = (html: string): string => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim() ?? 'Browse A to Z';

/** The page's own <title>, so the tab reads the same as the search result. */
const docTitle = (doc: string): string | undefined => new DOMParser().parseFromString(doc, 'text/html').title || undefined;

/** The #seo-content of a static page, when its canonical names this path. */
export function seoContentOf(doc: string, path: string): string | null {
  const parsed = new DOMParser().parseFromString(doc, 'text/html');
  const links = parsed.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]');
  const href = links.length ? links[links.length - 1].getAttribute('href') : null;
  if (!href || normPath(new URL(href, 'https://www.vinaxmusic.online').pathname) !== normPath(path)) return null;
  const html = parsed.getElementById('seo-content')?.innerHTML.trim();
  return html || null;
}

export default function AzBrowsePage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState<State>(() => {
    const kept = serverPageFor(pathname);
    return kept ? { status: 'ready', html: kept.html, title: kept.title ?? titleOf(kept.html) } : { status: 'loading' };
  });

  useEffect(() => {
    const kept = serverPageFor(pathname);
    if (kept) {
      setState({ status: 'ready', html: kept.html, title: kept.title ?? titleOf(kept.html) });
      return;
    }
    const ctl = new AbortController();
    setState({ status: 'loading' });
    fetch(pathname, { signal: ctl.signal, headers: { accept: 'text/html' } })
      .then((r) => (r.ok ? r.text() : ''))
      .then((doc) => {
        const html = doc ? seoContentOf(doc, pathname) : null;
        setState(html ? { status: 'ready', html, title: docTitle(doc) ?? titleOf(html) } : { status: 'missing' });
      })
      .catch(() => {
        if (!ctl.signal.aborted) setState({ status: 'missing' });
      });
    return () => ctl.abort();
  }, [pathname]);

  usePageTitle(state.status === 'ready' ? state.title : 'Browse A to Z');

  // Same-site links open inside the app instead of loading the page again.
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const a = (e.target as HTMLElement).closest('a');
    const href = a?.getAttribute('href');
    if (!a || !isAppPath(href) || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(href);
  };

  if (state.status === 'loading') return <div className="vx-sec"><ListSkeleton /></div>;
  if (state.status === 'missing')
    return (
      <div className="vx-sec">
        <EmptyState
          title="Nothing here yet"
          message="This page is not built yet. Discover has every language, mood and chart."
          action={<Link to="/discover" className="px-5 rounded-full btn-primary text-sm">Open Discover</Link>}
        />
      </div>
    );
  return (
    // The page's own text, written by the build for this URL: escaped there, never user input.
    <div className="vx-sec vx-article vx-az" onClick={onClick} dangerouslySetInnerHTML={{ __html: state.html }} />
  );
}
