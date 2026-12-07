/**
 * VinaX SEO — the brand in a page title, the way JioSaavn and Spotify end
 * theirs: " | VinaX Music", or " | VinaX" when the full name does not fit in
 * 70 characters. No imports, so the app's title hooks (first load) can use
 * it without pulling in the rest of the SEO engine.
 */

const NAME = 'VinaX Music';
const SHORT = 'VinaX';
const MAX = 70;

/** The two title suffixes: the full brand, and the short one for a title with no room. */
export const BRAND_SUFFIXES = [` | ${NAME}`, ` | ${SHORT}`] as const;

/** A title that already names the brand ("About VinaX Music …", "… | VinaX"). */
export const hasBrand = (title: string): boolean => /\bVinaX\b/i.test(title);

/** Each stem with the full brand, then with the short one, in order: the candidates for fitTitle. */
export const brandedTitles = (stems: readonly string[]): string[] => stems.flatMap((s) => BRAND_SUFFIXES.map((x) => `${s}${x}`));

/** The page title with the brand once. A title that already names VinaX is left alone. */
export function brandTitle(title?: string | null): string {
  const t = (title ?? '').trim();
  if (!t) return NAME;
  if (hasBrand(t)) return t;
  for (const x of BRAND_SUFFIXES) if (`${t}${x}`.length <= MAX) return `${t}${x}`;
  const short = BRAND_SUFFIXES[1];
  const room = MAX - short.length;
  const cut = t.slice(0, room - 1);
  const at = cut.lastIndexOf(' ');
  return `${cut.slice(0, at > room / 2 ? at : room - 1).replace(/[\s,.\-–—|:(]+$/, '')}…${short}`;
}
