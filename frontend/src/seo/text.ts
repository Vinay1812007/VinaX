/**
 * VinaX SEO — the small text rules every page shares: HTML escaping, JSON-LD
 * that cannot break out of its <script>, catalogue strings decoded once,
 * lists in English ("A, B and C"), titles within 70 characters and
 * descriptions within 160 (Bing refuses longer ones, Google cuts them).
 */
import { LANGUAGES } from '@/constants/languages';

export const TITLE_MAX = 70;
export const DESC_MIN = 50;
export const DESC_MAX = 160;

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const xmlEsc = esc;

/** JSON for a <script type="application/ld+json">: `<`, `>`, `&` and the line separators are escaped inside strings. */
export const jsonForScript = (value: unknown): string =>
  JSON.stringify(value ?? null)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'));

/** Catalogue strings arrive HTML-escaped (&quot;, &amp;, &#039;): decoded once, so esc() never double-escapes. */
export const plain = (s: unknown): string =>
  String(s ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

export const capWord = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "A, B and C". */
export function listText(names: readonly string[]): string {
  const list = names.filter(Boolean);
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** "A, B and C", or "A, B, C and more" past three. */
export function someOf(names: readonly string[], max = 3): string {
  const top = names.slice(0, max);
  return names.length > max ? `${top.join(', ')} and more` : listText(top);
}

/** A song name for a list: without "(From …)", "(Telugu)" and other brackets. */
export const shortName = (t: string): string => t.replace(/\s*[([][^)\]]*[)\]]/g, '').trim() || t;

/** The film in a catalogue name: 'Mahi (From "Deewana")' → "Deewana". */
export function filmOf(text: string | undefined | null): string | undefined {
  const m = /\(From\s+["“]([^"”]+)["”]\)/i.exec(String(text ?? ''));
  return m ? m[1].trim() : undefined;
}

/** "(Original Motion Picture Soundtrack)" and the like at the end of an album name. */
export const SOUNDTRACK = /\s*[([]?\s*(?:original\s+)?(?:motion\s+picture\s+)?soundtrack\s*[)\]]?\s*$|\s*[([]\s*ost\s*[)\]]\s*$/i;
/** An album name that already says it is a set of songs. */
export const SONGS_WORD = /\b(?:songs|hits|collection|jukebox|mix|vol\.?\s*\d+)\b/i;
export const FROM = /\s*\(From\s+["“][^)]*\)/i;
/**
 * A compilation's name, not a film's: "World Music Day 2026", "Wedding Love
 * Songs", "Arijit Singh Hits". A year alone is not one ("1942: A Love Story"
 * is a film); only "Day 2026", "Edition 2024" and the like count.
 */
export const COMPILATION = /\b(?:songs|hits|collection|jukebox|mix|mashup|vol\.?\s*\d+|trending|best of|top \d+|playlist|essentials|lofi|(?:day|edition|special|party|countdown|rewind|recap|chart|charts|festival|season)\s+(?:19|20)\d\d)\b/i;

/** "a Telugu song", "an English song". */
export const aAn = (words: string): string => `${/^[aeiou]/i.test(words) ? 'an' : 'a'} ${words}`;

/** "4:18". */
export function clock(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** "PT4M18S". */
export function isoDuration(secs: number | null | undefined): string | undefined {
  const n = Number(secs);
  if (!n || n <= 0) return undefined;
  return `PT${Math.floor(n / 60)}M${Math.floor(n % 60)}S`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** '2019-02-16' → '16 February 2019'; anything else is undefined. */
export function longDate(iso: unknown): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return undefined;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : undefined;
}

export const isIsoDate = (v: unknown): v is string => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));

/** A catalogue language id ("telugu") as a BCP-47 tag ("te"). */
export function langTag(language: string | null | undefined): string | undefined {
  if (!language) return undefined;
  return LANGUAGES.find((l) => l.id === language.toLowerCase())?.locales[0];
}

/** Catalogue language → "Telugu"; unknown or missing → ''. */
export function langLabel(language: string | null | undefined): string {
  if (!language) return '';
  const l = language.toLowerCase();
  return LANGUAGES.find((x) => x.id === l)?.label ?? (l === 'unknown' ? '' : capWord(l));
}

/** A description within 160 characters, cut at a word with an ellipsis when it must be. */
export function clampDesc(s: string): string {
  if (s.length <= DESC_MAX) return s;
  const cut = s.slice(0, DESC_MAX - 3);
  const at = cut.lastIndexOf(' ');
  return `${cut.slice(0, at > 120 ? at : DESC_MAX - 3)}…`;
}

/**
 * Sentences up to 160 characters: the first `must` always (the first one
 * goes if the required sentences run long and the rest fit), then each later
 * one that still fits. A sentence may be given in a long and a short form
 * (an array): the first that fits is used. No sentence is cut in half.
 */
export function fitDesc(sentences: Array<string | string[] | false | undefined | null>, must = 2): string {
  const list = sentences.filter((s): s is string | string[] => !!s && s.length > 0);
  const first = (s: string | string[]) => (Array.isArray(s) ? s[0] : s);
  const head = list.slice(0, must).map(first).join(' ');
  const rest = list.slice(1, must).map(first).join(' ');
  let out = head.length > DESC_MAX && rest && rest.length <= DESC_MAX ? rest : clampDesc(head);
  for (const s of list.slice(must)) {
    const fit = (Array.isArray(s) ? s : [s]).find((x) => x && `${out} ${x}`.length <= DESC_MAX);
    if (fit) out = `${out} ${fit}`;
  }
  return out;
}

/** The first of several titles within 70 characters, else the last cut at a word. */
export function fitTitle(options: readonly string[], max = TITLE_MAX): string {
  const fit = options.find((t) => t.length <= max);
  if (fit) return fit;
  const last = options[options.length - 1] ?? '';
  const cut = last.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${cut.slice(0, at > 30 ? at : max - 1).replace(/[\s,.\-–—|:(]+$/, '')}…`;
}

/** Words of visible text in an HTML fragment. */
export const wordCount = (html: string): number => html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter((w) => /\w/.test(w)).length;
