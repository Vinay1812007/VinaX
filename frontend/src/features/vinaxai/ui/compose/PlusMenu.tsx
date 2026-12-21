/**
 * VinaX AI — the composer's + menu: files and photos, web search,
 * Research, the reply style for this chat, a skill for the next message, connectors and
 * Create image. Only what the server offers is shown.
 */
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AttachIcon, CameraIcon, CompassIcon, ConnectorIcon, GlobeIcon, ImageIcon, PlusIcon, SettingsIcon, SparkleIcon, WriteIcon } from '../aiIcons';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { useT } from '@/i18n';
import { AI_SETTINGS_KEY, CONNECTORS_KEY, getAiSettings, listConnectors, listSkills, SKILLS_KEY, type AiSettings } from '../../engine/api';
import type { ChatStyle } from '../../engine/chatState';
import { usePrefs, REPLY_STYLES, type ReplyStyle } from '../../engine/prefs';
import { onPinChange, pickableSkills, pinnedSkill, pinSkill } from '../../engine/skills';
import { setChatStyle, useChatStore } from '../../engine/store';
import type { ModelsResponse } from '../../engine/types';
import { Menu, type MenuEntry } from './Menu';

export const STYLE_LABELS: Record<ReplyStyle, [string, string]> = {
  normal: ['Normal', 'The usual replies'],
  concise: ['Concise', 'Shorter and to the point'],
  explanatory: ['Explanatory', 'More detail and the reasons'],
  formal: ['Formal', 'Clear and professional'],
  learning: ['Learning', 'Guides you to the answer'],
};
const isBuiltin = (id: string): id is ReplyStyle => (REPLY_STYLES as readonly string[]).includes(id);

/** The account's saved style by name ('Normal' when it names a style that is gone or nothing loaded). */
export function savedStyleName(settings: AiSettings | undefined, t: (k: string) => string): string {
  const id = settings?.style ?? 'normal';
  if (isBuiltin(id)) return t(STYLE_LABELS[id][0]);
  return settings?.customStyles.find((c) => c.id === id)?.name ?? t('Normal');
}

/** The name the + menu shows for this chat's style. */
export function chatStyleName(style: ChatStyle | null, settings: AiSettings | undefined, t: (k: string, v?: Record<string, string>) => string): string {
  if (!style) return t('Default ({name})', { name: savedStyleName(settings, t) });
  return style.kind === 'custom' ? style.name : isBuiltin(style.id) ? t(STYLE_LABELS[style.id][0]) : style.id;
}

const short = (text: string): string => (text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text);

const SEARCH_LABELS = { auto: 'Auto', on: 'On', off: 'Off' } as const;

/** The skill pinned for the next message (it clears itself once sent). */
export const usePinnedSkill = (): string | null => useSyncExternalStore(onPinChange, pinnedSkill, pinnedSkill);

interface Props {
  models: ModelsResponse | undefined;
  onAddFiles(): void;
  onTakePhoto(): void;
  research: boolean;
  onResearch(on: boolean): void;
  imageMode: boolean;
  onImageMode(on: boolean): void;
  disabled?: boolean;
}

export function PlusMenu({ models, onAddFiles, onTakePhoto, research, onResearch, imageMode, onImageMode, disabled }: Props): ReactNode {
  const t = useT();
  const phone = useLayoutClass() === 'compact';
  const prefs = usePrefs();
  const pinned = usePinnedSkill();
  const chatStyle = useChatStore((s) => s.style);
  const [opened, setOpened] = useState(false);
  // The account's saved style and its own styles (Settings › Personalization reads the same).
  const settings = useQuery({ queryKey: AI_SETTINGS_KEY, queryFn: getAiSettings, staleTime: 60_000, enabled: opened });
  const skills = useQuery({ queryKey: SKILLS_KEY, queryFn: listSkills, staleTime: 5 * 60_000, enabled: opened });
  const connectorsOn = models?.connectors?.enabled === true;
  const own = useQuery({ queryKey: CONNECTORS_KEY, queryFn: listConnectors, staleTime: 5 * 60_000, enabled: opened && connectorsOn && models?.connectors?.custom === true });

  const entries = (): MenuEntry[] => {
    const out: MenuEntry[] = [
      { kind: 'item', id: 'files', label: t('Add files and photos'), icon: <AttachIcon className="ax-ico-sm" />, onSelect: onAddFiles },
    ];
    if (phone) out.push({ kind: 'item', id: 'camera', label: t('Take a photo'), icon: <CameraIcon className="ax-ico-sm" />, onSelect: onTakePhoto });
    out.push({ kind: 'sep', id: 's1' });
    if (models?.search) {
      out.push({
        kind: 'sub', id: 'search', label: t('Web search'), value: t(SEARCH_LABELS[prefs.webSearch]), icon: <GlobeIcon className="ax-ico-sm" />,
        entries: () => ([
          ['auto', t('Auto'), t('Searches when a question needs it')],
          ['on', t('On'), t('Searches for every message')],
          ['off', t('Off'), t('Never searches')],
        ] as const).map(([v, label, hint]): MenuEntry => ({ kind: 'radio', id: `search-${v}`, label, hint, checked: prefs.webSearch === v, onSelect: () => prefs.set({ webSearch: v }) })),
      });
    }
    if (models?.research) {
      out.push({ kind: 'check', id: 'research', label: t('Research'), hint: t('Several searches, then a report with sources'), icon: <CompassIcon className="ax-ico-sm" />, checked: research, switch: true, onToggle: () => onResearch(!research) });
    }
    // Style is for this chat only; "Default" is the style saved in Settings.
    const myStyles = Array.isArray(settings.data?.customStyles) ? settings.data.customStyles : [];
    out.push({
      kind: 'sub', id: 'style', label: t('Style'), value: chatStyle ? chatStyleName(chatStyle, settings.data, t) : t('Default'), icon: <WriteIcon className="ax-ico-sm" />,
      entries: () => [
        { kind: 'radio', id: 'style-default', label: chatStyleName(null, settings.data, t), hint: t('Your style from Settings'), checked: !chatStyle, onSelect: () => setChatStyle(null) },
        { kind: 'sep', id: 'style-sep' },
        ...REPLY_STYLES.map((s): MenuEntry => ({ kind: 'radio', id: `style-${s}`, label: t(STYLE_LABELS[s][0]), hint: t(STYLE_LABELS[s][1]), checked: chatStyle?.kind === 'builtin' && chatStyle.id === s, onSelect: () => setChatStyle({ kind: 'builtin', id: s }) })),
        ...(myStyles.length ? [{ kind: 'sep' as const, id: 'style-own-sep' }] : []),
        ...myStyles.map((c): MenuEntry => ({ kind: 'radio', id: `style-own-${c.id}`, label: c.name, hint: short(c.text), checked: chatStyle?.kind === 'custom' && chatStyle.id === c.id, onSelect: () => setChatStyle({ kind: 'custom', id: c.id, name: c.name, text: c.text }) })),
      ],
    });
    const list = pickableSkills(skills.data, prefs.skillsOff);
    out.push({
      kind: 'sub', id: 'skills', label: t('Skills'), value: list.find((s) => s.id === pinned)?.name, icon: <SparkleIcon className="ax-ico-sm" />,
      entries: () => [
        { kind: 'radio', id: 'skill-none', label: t('No skill'), hint: prefs.skillsAuto ? t('VinaX AI picks one when it fits') : undefined, checked: !pinned, onSelect: () => pinSkill(null) },
        ...(skills.isPending ? [{ kind: 'item' as const, id: 'skill-wait', label: t('Loading'), disabled: true, onSelect: () => undefined }] : []),
        ...list.map((s): MenuEntry => ({ kind: 'radio', id: `skill-${s.id}`, label: s.name, hint: s.description || undefined, checked: pinned === s.id, onSelect: () => pinSkill(s.id) })),
        { kind: 'sep', id: 'skill-sep' },
        { kind: 'link', id: 'skill-manage', label: t('Manage skills'), icon: <SettingsIcon className="ax-ico-sm" />, to: '/vinaxai/settings/capabilities' },
      ],
    });
    if (connectorsOn) {
      const builtin = models?.connectors?.builtin ?? [];
      const mine = Array.isArray(own.data?.items) ? own.data.items.filter((c) => c.enabled) : [];
      const on = new Set(prefs.connectors);
      const toggle = (id: string) => prefs.set({ connectors: on.has(id) ? prefs.connectors.filter((c) => c !== id) : [...prefs.connectors, id].slice(0, 20) });
      out.push({
        kind: 'sub', id: 'connectors', label: t('Connectors'), value: on.size ? String(on.size) : undefined, icon: <ConnectorIcon className="ax-ico-sm" />,
        entries: () => [
          ...[...builtin, ...mine].map((c): MenuEntry => ({ kind: 'check', id: `conn-${c.id}`, label: c.name, hint: 'description' in c ? c.description || undefined : undefined, checked: on.has(c.id), switch: true, onToggle: () => toggle(c.id) })),
          ...(builtin.length + mine.length === 0 ? [{ kind: 'item' as const, id: 'conn-none', label: t('No connectors yet'), disabled: true, onSelect: () => undefined }] : []),
          { kind: 'sep', id: 'conn-sep' },
          { kind: 'link', id: 'conn-manage', label: t('Manage connectors'), icon: <SettingsIcon className="ax-ico-sm" />, to: '/vinaxai/settings/capabilities' },
        ],
      });
    }
    if (models?.images?.enabled) {
      out.push({ kind: 'sep', id: 's2' }, { kind: 'check', id: 'image', label: t('Create image'), hint: t('Describe a picture to make'), icon: <ImageIcon className="ax-ico-sm" />, checked: imageMode, onToggle: () => onImageMode(!imageMode) });
    }
    return out;
  };

  return (
    <Menu
      label={t('Add to your message')}
      entries={entries}
      trigger={(p) => (
        <button
          type="button" {...p} className="ax-icon-btn axc-plus" aria-label={t('Add files and more')} disabled={disabled}
          onClick={() => { setOpened(true); p.onClick(); }}
        >
          <PlusIcon className="ax-ico" />
        </button>
      )}
    />
  );
}
