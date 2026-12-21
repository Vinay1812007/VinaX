/**
 * VinaX AI — the model and thinking picker beside Send: Auto first, then
 * the models in the server's groups (one that cannot answer now, or is
 * locked for this account, is shown with the reason and cannot be picked),
 * then how hard it thinks: the levels the picked model really has.
 */
import type { ReactNode } from 'react';
import { ChevronDownIcon, IdeaIcon, ShieldIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { usePrefs } from '../../engine/prefs';
import { THINKING_CHOICES, type ModelsResponse, type PickerModel, type ThinkingChoice, type ThinkingLevel } from '../../engine/types';
import { Menu, type MenuEntry } from './Menu';

/** Group names are the model families' own (the truth), the rest plain words. */
export const GROUP_LABELS: Record<string, string> = {
  fast: 'Fast', balanced: 'Balanced', smart: 'Smart', vision: 'Vision', code: 'Code', claude: 'Claude', more: 'More models', cloudflare: 'Cloudflare', apinex: 'APInex',
};
export const THINKING_LABELS: Record<ThinkingChoice, [string, string]> = {
  auto: ['Auto', 'Matches each message'],
  fast: ['Fast', 'Quick answers'],
  standard: ['Standard', 'A careful answer'],
  extended: ['Extended', 'Thinks longer on hard questions'],
  max: ['Maximum', 'Thinks the longest'],
};
const ALL_LEVELS: readonly ThinkingLevel[] = ['fast', 'standard', 'extended', 'max'];

/** The picked model, or null for Auto (or a model no longer offered). */
export function pickedModel(models: ModelsResponse | undefined, id: string): PickerModel | null {
  if (id === 'auto' || !Array.isArray(models?.models)) return null;
  return models.models.find((m) => m.id === id) ?? null;
}

/** The thinking choices the picked model (or Auto) offers, Auto first. */
export function thinkingChoices(models: ModelsResponse | undefined, model: PickerModel | null): ThinkingChoice[] {
  const levels: readonly ThinkingLevel[] = model
    ? (model.flags.thinking || model.thinkingLevels?.length ? model.thinkingLevels ?? ['standard'] : [])
    : models?.autoThinking?.length ? models.autoThinking : ALL_LEVELS;
  return THINKING_CHOICES.filter((c) => c === 'auto' || levels.includes(c));
}

const canPick = (m: PickerModel): boolean => m.available && !m.locked;

export function ModelPicker({ models, disabled }: { models: ModelsResponse; disabled?: boolean }): ReactNode {
  const t = useT();
  const model = usePrefs((s) => s.model);
  const thinking = usePrefs((s) => s.thinking);
  const set = usePrefs((s) => s.set);
  const picked = pickedModel(models, model);
  const choices = thinkingChoices(models, picked);
  const level: ThinkingChoice = choices.includes(thinking) ? thinking : 'auto';
  const list = Array.isArray(models.models) ? models.models : [];
  const groups = Array.isArray(models.groups) && models.groups.length ? models.groups : [...new Set(list.map((m) => m.group))];

  const choose = (id: string) => {
    const next = pickedModel(models, id);
    const allowed = thinkingChoices(models, next);
    set({ model: id, ...(allowed.includes(thinking) ? {} : { thinking: 'auto' }) });
  };
  const reason = (m: PickerModel): string | undefined => {
    if (m.locked || m.reason === 'locked') return t('Not open to your account');
    if (m.reason === 'busy') return t('Busy right now');
    if (!m.available) return t('Not available right now');
    return m.description || undefined;
  };

  const entries = (): MenuEntry[] => {
    const out: MenuEntry[] = [
      { kind: 'radio', id: 'auto', label: t('Auto'), hint: t('Picks a model for each message'), checked: !picked, onSelect: () => choose('auto') },
    ];
    for (const g of groups) {
      const inGroup = list.filter((m) => m.group === g);
      if (!inGroup.length) continue;
      out.push({
        kind: 'group', id: `g-${g}`, label: t(GROUP_LABELS[g] ?? g),
        entries: inGroup.map((m): MenuEntry => ({
          kind: 'radio', id: m.id, label: m.name, hint: reason(m), checked: picked?.id === m.id, disabled: !canPick(m),
          icon: m.locked ? <ShieldIcon className="ax-ico-sm" /> : undefined,
          onSelect: () => choose(m.id),
        })),
      });
    }
    if (choices.length > 1) {
      out.push({ kind: 'sep', id: 'sep' }, {
        kind: 'sub', id: 'thinking', label: t('Thinking'), value: t(THINKING_LABELS[level][0]), icon: <IdeaIcon className="ax-ico-sm" />,
        entries: () => choices.map((c): MenuEntry => ({ kind: 'radio', id: `think-${c}`, label: t(THINKING_LABELS[c][0]), hint: t(THINKING_LABELS[c][1]), checked: level === c, onSelect: () => set({ thinking: c }) })),
      });
    }
    return out;
  };

  const name = picked?.name ?? t('Auto');
  return (
    <Menu
      label={t('Model and thinking')}
      align="end"
      className="axc-model-anchor"
      entries={entries}
      trigger={(p) => (
        <button type="button" {...p} className="axc-model-btn" disabled={disabled}>
          <span className="sr-only">{t('Model:')} </span>
          <span className="axc-model-name">{name}</span>
          {level !== 'auto' && <span className="axc-model-level"><span className="axc-model-dot" aria-hidden="true">·</span><span className="sr-only">, {t('Thinking')}: </span>{t(THINKING_LABELS[level][0])}</span>}
          <ChevronDownIcon className="ax-ico-xs" />
        </button>
      )}
    />
  );
}
