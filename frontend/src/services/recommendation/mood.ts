import type { Song } from '@/types';
import { soundOf } from '@/services/sound/store';

export type Mood = 'romantic' | 'energetic' | 'chill' | 'melancholy' | 'devotional' | 'neutral';

// Order matters: more specific moods first so e.g. a devotional title is not
// mislabelled romantic. Keyword sets are multilingual (Indian-music aware).
const KEYWORDS: Array<[Mood, RegExp]> = [
  ['devotional', /\b(god|bhajan|devotional|mantra|prayer|ayyappa|shiva|krishna|rama|allah|hanuman|durga|bhakti|aarti|kirtan)\b/],
  ['romantic', /\b(love|loving|romance|romantic|pyaar|pyar|prema|prem|dil|heart|kiss|valentine|kaadhal|priya|crush|jaan|sweet|cute)\b/],
  ['energetic', /\b(party|dance|dj|club|beat|rock|mass|blast|dhol|bhangra|thumka|nonstop|remix|banger|hyper)\b/],
  ['melancholy', /\b(sad|alone|tears|broken|breakup|miss|dard|viraham|cry|lonely|heartbreak|judaai|gham)\b/],
  ['chill', /\b(chill|lofi|lo-fi|slow|soft|melody|acoustic|rain|night|sleep|calm|soothing|relax|unplugged)\b/],
];

/**
 * Best-effort mood inference from a song's title + subtitle keywords.
 * Deterministic and intentionally rough: `inferMood` below sets it right with
 * what the song sounds like, once that has been measured.
 */
export function moodFromText(text: string): Mood {
  const t = text.toLowerCase();
  for (const [mood, re] of KEYWORDS) {
    if (re.test(t)) return mood;
  }
  return 'neutral';
}

/** 1.45 — measured energy from here up is a dance song, and from CALM down a calm one, whatever the title says. */
export const LIVELY = 0.8;
export const CALM = 0.25;

export function inferMood(song: Song | null | undefined): Mood {
  if (!song) return 'neutral';
  const said = moodFromText(`${song.title} ${song.subtitle}`);
  const energy = soundOf(song.id)?.energy;
  if (energy === undefined || said === 'devotional') return said;
  if (energy >= LIVELY) return 'energetic';
  // Sound cannot tell sad from romantic from restful: a title that says one of them is believed.
  if (energy <= CALM) return said === 'neutral' || said === 'energetic' ? 'chill' : said;
  return said === 'energetic' || said === 'chill' ? 'neutral' : said;
}

/** 0..1 mood similarity; 'neutral' stays flexible so it never over-penalizes. */
export function moodMatchScore(a: Mood, b: Mood): number {
  if (a === b) return 1;
  if (a === 'neutral' || b === 'neutral') return 0.4;
  return 0.1;
}
