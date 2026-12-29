/**
 * 13.0 — VinaX needs a Google account. Until the listener signs in, every
 * screen is this one: the VinaX mark, one line on what signing in does, and
 * the Google button. The legal pages stay readable without an account (the
 * sign-in screen links to them, and Google's sign-in requires a public
 * privacy policy).
 *
 * 13.5.0 — pages the server publishes for every URL (Charts, hubs…) show
 * their own text to signed-out visitors (PublicPage); playing and saving
 * still need the account.
 *
 * 13.9 — browse first, sign in to listen. A visitor may open the live app on
 * every browse page (Discover, Charts, Search, songs, albums,
 * artists, videos and the language and mood hubs); tapping play, like or
 * save asks them to sign in right there (services/auth/gate, SignInPrompt).
 * The personal pages (Library, Settings…) send the visitor to /login?next=…
 * (pages/auth, since 1.13.22; it was a sign-in screen at the same URL); since 1.11
 * Home opens signed out too, as the catalogue-only GuestHome.
 * A direct load of a published URL still shows the cheap published text —
 * search engines and first-time landers cost no catalogue calls — with an
 * "Explore first" way into the live app.
 */
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, useLocation, useMatches } from 'react-router-dom';
import { validateSession } from '@/services/auth/google';
import { guestBrowseChosen, rememberGuestBrowse, setGuestBrowsing } from '@/services/auth/gate';
import { serverPageFor } from '@/services/seo/serverPage';
import { HUB_LANGUAGES } from '@/constants/languages';
import { MOOD_HUBS } from '@/constants/hubs';
import { isCollectionPath } from '@/constants/collections';
import { useAccount } from './useAccount';
import { GetAppSlot } from './GetAppSlot';

// 13.5.0 — a published page's own text, for signed-out visitors (and search engines).
const PublicPage = lazy(() => import('./PublicPage'));

/** Pages anyone may read without signing in.
 *  13.4.0 — About, Help, Get the app and Copyright joined the legal pages:
 *  they are plain text (no catalogue calls), they answer what a visitor asks
 *  before signing in, and they are what a search engine should be able to
 *  read and list under the site's name. Before, every one of these URLs
 *  rendered the same sign-in screen once the app had loaded. */
export const PUBLIC_PATHS = new Set(['/privacy', '/terms', '/contact', '/about', '/help', '/download', '/dmca']);

/** Public pages that need the live app even signed out: Help's feedback form,
 *  Get the app's download button and the Daily Puzzle (a shared result is an invitation). The rest read the same from the
 *  server's text (13.5.0). */
const LIVE_PUBLIC_PATHS = new Set(['/help', '/download', '/daily']);

/** 13.9 — pages a visitor may browse signed out; playing and saving ask them to sign in.
 *  /explore and /regions are old addresses that redirect to Discover and Languages. */
const BROWSE_PATHS = new Set(['/songs', '/albums', '/artists', '/explore', '/discover', '/charts', '/top-songs', '/trending', '/most-searched', '/search', '/languages', '/moods', '/movies', '/regions', '/videos', '/podcasts', '/new-releases', '/top-artists', '/top-playlists']);
// 15.0 — shared playlist pages (/p/<id>), profiles (/u/<handle>) and planned parties (/party/<id>) open from a link signed out.
const BROWSE_PREFIXES = ['/songs/', '/albums/', '/artists/', '/search/', '/song/', '/album/', '/artist/', '/playlist/', '/video/', '/lyrics/', '/browse/', '/podcast/', '/p/', '/u/', '/party/'];
const HUB_PATHS = new Set(HUB_LANGUAGES.flatMap((l) => [`/${l}-songs`, ...MOOD_HUBS.map((m) => `/${l}-${m.slug}-songs`)]));

/** True for a path a signed-out visitor may open in the live app.
 *  1.11 — Home too: a signed-out visitor gets the catalogue Home
 *  (features/home/GuestHome.tsx) with a sign-in card.
 *  1.17.2 — a shared video (/flow?v=<id>; the old /video/<id> redirects
 *  there) opens signed out, as /video/<id> did; Flow without one stays personal. */
export function browsableSignedOut(path: string, search = ''): boolean {
  if (path === '/flow') return !!new URLSearchParams(search).get('v');
  return path === '/' || BROWSE_PATHS.has(path) || HUB_PATHS.has(path) || isCollectionPath(path) || BROWSE_PREFIXES.some((p) => path.startsWith(p) && path.length > p.length);
}

export function AuthGate({ children }: { children: ReactNode }): ReactNode {
  const account = useAccount();
  const { pathname, search, hash } = useLocation();
  // A session the server no longer accepts (expired, account deleted) signs out here.
  // 13.4.0 — keyed on the session string, not the account object: a refreshed
  // name or photo is a new object, and re-checking on each one was a loop.
  const session = account?.session ?? null;
  useEffect(() => {
    if (session) void validateSession();
  }, [session]);
  // 13.9 — arm the play / save gate while a signed-out visitor browses.
  useEffect(() => {
    setGuestBrowsing(!account);
    return () => setGuestBrowsing(false);
  }, [account]);
  const path = pathname.replace(/\/+$/, '') || '/';
  // QA 2026-12-21 — an address no page answers (a typo, an old link) is "Page
  // not found" for everybody. It used to send a signed-out visitor to /login,
  // which looked like a login wall and told search engines nothing.
  const notFound = useMatches().some((m) => (m.handle as { notFound?: boolean } | undefined)?.notFound);
  if (account || LIVE_PUBLIC_PATHS.has(path)) return <>{children}</>;
  // 13.5.0 — signed out on a page the server published (Charts, Top songs,
  // language and mood hubs, About, Privacy…): that page's text with a
  // sign-in card, instead of the same sign-in screen on every URL. It loads
  // no app shell and makes no catalogue calls. Home is the live catalogue Home (1.11).
  const published = path !== '/' ? serverPageFor(pathname) : null;
  if (notFound && !published) return <>{children}</>;
  // 13.9 — a browse page reached inside the app, or anywhere once the visitor
  // chose to explore: the live page, with play and save asking to sign in.
  if (browsableSignedOut(path, search) && (!published || guestBrowseChosen())) {
    rememberGuestBrowse();
    return <>{children}</>;
  }
  // Reached inside the app (a link, not a page load): the live page.
  if (!published && PUBLIC_PATHS.has(path)) return <>{children}</>;
  // A personal page (Library, Settings…): the sign-in page, then back here.
  // (The address is built here, not with services/auth/next: this file is in the first load.)
  if (!published) return <Navigate to={`/login?next=${encodeURIComponent(`${pathname}${search}${hash}`)}`} replace />;
  return (
    <Suspense fallback={<main className="min-h-dvh bg-ink-950" aria-busy="true" />}>
      <GetAppSlot />
      <PublicPage page={published} />
    </Suspense>
  );
}

