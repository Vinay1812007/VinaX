/**
 * VinaX AI — what the model picker's search box keeps: a model whose name,
 * one-line description or group name has every typed word. Case and
 * accents are ignored ("gpt oss", "GPT-OSS" and "Gpt‑öss" all match), so
 * is the order of the words. Pure, so it is tested without a browser.
 */
import type { PickerModel } from '../../engine/types';

export interface ModelGroup {
  group: string;
  label: string;
  models: PickerModel[];
}

/** Lower case, no accents, dashes and dots read as spaces. */
export function fold(s: string): string {
  return s.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[\s\-‐-―_.·/]+/g, ' ').trim();
}

/** The words of a query, folded; empty when nothing real was typed. */
export function queryWords(q: string): string[] {
  const f = fold(q);
  return f ? f.split(' ') : [];
}

/** True when every word appears somewhere in the texts (joined, so "gpt oss" finds "GPT-OSS"). */
export function matchesWords(words: readonly string[], ...texts: Array<string | undefined>): boolean {
  if (!words.length) return true;
  const hay = ` ${texts.filter(Boolean).map((t) => fold(t as string)).join(' ')} `;
  const tight = hay.replace(/ /g, '');
  return words.every((w) => hay.includes(w) || tight.includes(w));
}

/**
 * The models in their groups (in the server's group order), keeping only
 * those that match. A group's name is matched in English and in the
 * person's language (`labelOf` gives both), so "fast" finds the Fast group.
 */
export function filterModels(
  models: readonly PickerModel[],
  groups: readonly string[],
  q: string,
  labelOf: (group: string) => { label: string; english: string },
): ModelGroup[] {
  const words = queryWords(q);
  const out: ModelGroup[] = [];
  for (const g of groups) {
    const { label, english } = labelOf(g);
    const kept = models.filter((m) => m.group === g && matchesWords(words, m.name, m.description, label, english));
    if (kept.length) out.push({ group: g, label, models: kept });
  }
  return out;
}
