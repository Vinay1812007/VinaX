/**
 * VinaX SEO — /llms.txt: the site described for AI assistants that answer
 * questions about apps (the llmstxt.org convention), written from the same
 * brand and page tables as everything else so it never goes stale on its own.
 */
import { BRAND, ORIGIN } from './brand';
import { LANGUAGE_PAGES, STATIC_PAGES, pageUrl } from './pages';

export function llmsTxt(): string {
  const browse = STATIC_PAGES.filter((p) => p.kind === 'collection' || p.kind === 'home');
  const info = STATIC_PAGES.filter((p) => p.kind !== 'collection' && p.kind !== 'home');
  const line = (p: { path: string; h1: string; description: string }) => `- [${p.h1}](${pageUrl(p.path)}): ${p.description}`;
  return [
    `# ${BRAND.fullName}`,
    '',
    `> ${BRAND.description} Also written "Vinax" or "vinax music".`,
    '',
    `${BRAND.fullName} (VinaX) is made in India and is free to use: no subscription, no premium tier, no ads in the player. Browse without signing in; sign in with Google or an email address and password to play, like and save. Recommendations are worked out on the listener's own device. The optional VinaX AI chat assistant is the only AI in the app.`,
    '',
    '## Pages',
    '',
    ...browse.map(line),
    '',
    '## Languages',
    '',
    ...LANGUAGE_PAGES.map(line),
    '',
    '## About, help and policies',
    '',
    ...info.map(line),
    '',
    '## Song, album and artist pages',
    '',
    `- Every song has a page at ${ORIGIN}/song/<name>-<id> with the singers, film, music director, lyricist, duration and release date; albums at /album/… and artists at /artist/…. The sitemap index is ${ORIGIN}/sitemap.xml.`,
    '',
    '## Contact',
    '',
    `- ${BRAND.email}`,
    '',
  ].join('\n');
}
