import { boundedLevenshtein } from './didYouMean';

/**
 * 1.35 — how a typed word meets a word of a title or a name: the same word,
 * the start of it ("ariji" → "arijit"), a slip or two ("arjit", "wekend") or
 * its start with one letter skipped ("wek" → "weeknd").
 * Both sides arrive folded (lower case, no accents, no punctuation).
 */
export function wordMatches(typed: string, word: string): boolean {
  if (!typed || !word) return false;
  if (typed === word) return true;
  if (typed.length < 3) return false;
  if (word.startsWith(typed)) return true;
  const slips = typed.length >= 6 ? 2 : typed.length >= 4 ? 1 : 0;
  if (slips && boundedLevenshtein(typed, word, slips) <= slips) return true;
  // One letter skipped near the start of a longer word.
  return typed[0] === word[0] && word.length > typed.length && boundedLevenshtein(typed, word.slice(0, typed.length + 1), 1) <= 1;
}

/** Letters only, so "star boy" and "starboy" read the same. */
export const compact = (plainText: string): string => plainText.replace(/\s+/g, '');

/**
 * Other ways to ask the catalogue for the same words, best first: joined
 * ("star boy" → "starboy"), then without the last word or two, which are
 * usually the singer ("starboy the weeknd" → "starboy the", "starboy").
 */
export function queryVariants(plainQuery: string, max = 3): string[] {
  const words = plainQuery.split(' ').filter(Boolean);
  if (words.length < 2) return [];
  const out: string[] = [];
  const add = (q: string) => {
    if (q.length >= 3 && q !== plainQuery && !out.includes(q)) out.push(q);
  };
  if (words.length === 2 && compact(plainQuery).length <= 16) add(words.join(''));
  add(words.slice(0, -1).join(' '));
  if (words.length > 2) add(words.slice(0, -2).join(' '));
  return out.slice(0, max);
}
