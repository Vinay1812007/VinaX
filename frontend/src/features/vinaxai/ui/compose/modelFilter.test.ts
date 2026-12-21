import { describe, expect, it } from 'vitest';
import { filterModels, fold, matchesWords, queryWords } from './modelFilter';
import type { PickerModel } from '../../engine/types';

const model = (p: Partial<PickerModel>): PickerModel => ({
  id: 'x', name: 'X', provider: 'P', group: 'balanced', description: '', available: true,
  flags: { vision: false, web: false, thinking: false, code: false }, ...p,
});

const MODELS = [
  model({ id: 'gpt', name: 'GPT-OSS 120B', group: 'balanced', description: 'Strong all-rounder' }),
  model({ id: 'llama', name: 'Llama 3.3 70B', group: 'fast', description: 'Quick replies' }),
  model({ id: 'qwen', name: 'Qwen Coder', group: 'code', description: 'Writes and fixes code' }),
  model({ id: 'cafe', name: 'Café Model', group: 'more', description: 'Résumés and notes' }),
];
const GROUPS = ['fast', 'balanced', 'code', 'more'];
const LABELS: Record<string, string> = { fast: 'Fast', balanced: 'Balanced', code: 'Code', more: 'More models' };
const labelOf = (g: string) => ({ label: g === 'fast' ? 'వేగంగా' : LABELS[g], english: LABELS[g] });
const ids = (q: string) => filterModels(MODELS, GROUPS, q, labelOf).flatMap((g) => g.models.map((m) => m.id));

describe('model search', () => {
  it('an empty or blank query keeps every model, in the server’s group order', () => {
    expect(ids('')).toEqual(['llama', 'gpt', 'qwen', 'cafe']);
    expect(ids('   ')).toEqual(['llama', 'gpt', 'qwen', 'cafe']);
    expect(filterModels(MODELS, GROUPS, '', labelOf).map((g) => g.label)).toEqual(['వేగంగా', 'Balanced', 'Code', 'More models']);
  });
  it('matches the name, ignoring case and dashes', () => {
    expect(ids('gpt')).toEqual(['gpt']);
    expect(ids('GPT oss')).toEqual(['gpt']);
    expect(ids('gptoss')).toEqual(['gpt']);
    expect(ids('oss 120')).toEqual(['gpt']);
  });
  it('matches the description', () => {
    expect(ids('rounder')).toEqual(['gpt']);
    expect(ids('fixes')).toEqual(['qwen']);
  });
  it('matches the group name in English and in the person’s language', () => {
    expect(ids('code')).toEqual(['qwen']);
    expect(ids('fast')).toEqual(['llama']);
    expect(ids('వేగంగా')).toEqual(['llama']);
    expect(ids('more models')).toEqual(['cafe']);
  });
  it('ignores accents both ways', () => {
    expect(ids('cafe')).toEqual(['cafe']);
    expect(ids('CAFÉ')).toEqual(['cafe']);
    expect(ids('resumes')).toEqual(['cafe']);
  });
  it('every word must match, in any order; no match leaves no groups', () => {
    expect(ids('120b gpt')).toEqual(['gpt']);
    expect(ids('gpt coder')).toEqual([]);
    expect(filterModels(MODELS, GROUPS, 'zzz', labelOf)).toEqual([]);
  });
  it('drops groups with no models and unknown groups', () => {
    expect(filterModels(MODELS, ['vision', 'fast'], '', labelOf).map((g) => g.group)).toEqual(['fast']);
  });
  it('fold and words', () => {
    expect(fold('  Gpt‑ÖSS_120B. ')).toBe('gpt oss 120b');
    expect(queryWords(' Hello  World ')).toEqual(['hello', 'world']);
    expect(queryWords('')).toEqual([]);
    expect(matchesWords([], 'anything')).toBe(true);
    expect(matchesWords(['auto'], 'Auto', 'Picks a model for each message')).toBe(true);
    expect(matchesWords(['each'], undefined, 'Picks a model for each message')).toBe(true);
  });
});
