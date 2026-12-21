import { describe, expect, it } from 'vitest';
import TE from '@/i18n/te';
import HI from '@/i18n/hi';
import TA from '@/i18n/ta';
import KN from '@/i18n/kn';
import ML from '@/i18n/ml';
import { GROUP_LABELS, THINKING_LABELS, pickedModel, thinkingChoices } from './ModelPicker';
import { STYLE_LABELS } from './PlusMenu';
import type { ModelsResponse, PickerModel } from '../../engine/types';

describe('labels built at run time', () => {
  it('are in all five dictionaries', () => {
    const keys = [
      ...Object.values(STYLE_LABELS).flat(), ...Object.values(THINKING_LABELS).flat(), ...Object.values(GROUP_LABELS),
      'Auto', 'On', 'Off',
    ];
    for (const d of [TE, HI, TA, KN, ML]) for (const k of keys) expect(d[k], k).toBeTruthy();
  });
});

const model = (p: Partial<PickerModel>): PickerModel => ({
  id: 'x', name: 'X', provider: 'P', group: 'balanced', description: '', available: true,
  flags: { vision: false, web: false, thinking: false, code: false }, ...p,
});

describe('thinking choices', () => {
  const models = { enabled: true, configured: true, groups: ['balanced'], models: [model({ id: 'a' }), model({ id: 'b', flags: { vision: true, web: false, thinking: true, code: false }, thinkingLevels: ['standard', 'extended'] })], autoThinking: ['fast', 'standard'] } as ModelsResponse;

  it('Auto offers the levels Auto can give', () => {
    expect(thinkingChoices(models, null)).toEqual(['auto', 'fast', 'standard']);
  });
  it('a model offers only its own levels; one without thinking offers none', () => {
    expect(thinkingChoices(models, pickedModel(models, 'b'))).toEqual(['auto', 'standard', 'extended']);
    expect(thinkingChoices(models, pickedModel(models, 'a'))).toEqual(['auto']);
  });
  it('a model no longer offered reads as Auto', () => {
    expect(pickedModel(models, 'gone')).toBeNull();
    expect(pickedModel(models, 'auto')).toBeNull();
  });
});
