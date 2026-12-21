/**
 * Settings → Personalization: your preferences for every reply, the reply
 * language (this device) and the reply style, with your own styles. The
 * preferences and styles follow your account
 * (GET/PUT /api/ai/settings); each change shows at once and goes back if
 * it can't be saved. What older versions kept on this device (about you,
 * instructions) is offered once as the starting text.
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAction } from '../useAction';
import { useT } from '@/i18n';
import { AI_SETTINGS_KEY, AI_SETTINGS_LIMITS, AiError, getAiSettings, saveAiSettings, settingsNotice, type AiSettings, type CustomStyle } from '../../engine/api';
import { languageLabel, REPLY_LANGUAGES } from '../../engine/languages';
import { usePrefs } from '../../engine/prefs';
import { Skeleton, StateView } from '../StateView';
import { ConfirmButton, Group, Note, useFlash } from './controls';

type Patch = Parameters<typeof saveAiSettings>[0];

/** The built-in styles, in the order they are offered. */
export const BUILTIN_STYLES = [
  { id: 'normal', name: 'Normal', text: 'Replies as usual.' },
  { id: 'concise', name: 'Concise', text: 'Shorter, to the point.' },
  { id: 'explanatory', name: 'Explanatory', text: 'Teaches as it answers.' },
  { id: 'formal', name: 'Formal', text: 'Clear and professional.' },
  { id: 'learning', name: 'Learning', text: 'Helps you work it out.' },
] as const;

/** What older versions kept on this device, as one starting text (empty when nothing). */
export function legacyPreferences(p: { personalWork: string; personalAbout: string; personalInstructions: string }): string {
  return [p.personalWork ? `Work: ${p.personalWork}.` : '', p.personalAbout.trim(), p.personalInstructions.trim()].filter(Boolean).join('\n\n').slice(0, AI_SETTINGS_LIMITS.preferences);
}

export function PersonalizationSection(): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: AI_SETTINGS_KEY, queryFn: getAiSettings, staleTime: 60_000 });
  const [flash, setFlash] = useFlash();
  const [error, setError] = useState<string | null>(null);
  const setPrefs = usePrefs((s) => s.set);

  const save = useAction({
    mutationFn: (patch: Patch) => saveAiSettings(patch),
    // Synchronous, so a picked style shows as picked at once.
    onMutate: (patch) => {
      setError(null);
      const before = qc.getQueryData<AiSettings>(AI_SETTINGS_KEY);
      if (before) qc.setQueryData<AiSettings>(AI_SETTINGS_KEY, { ...before, ...patch, customStyles: (patch.customStyles as CustomStyle[] | undefined) ?? before.customStyles });
      return { before };
    },
    onError: (e, _patch, ctx) => {
      if (ctx?.before) qc.setQueryData(AI_SETTINGS_KEY, ctx.before);
      setError(settingsNotice(e instanceof AiError ? e.code : ''));
    },
    onSuccess: (saved, patch) => {
      qc.setQueryData(AI_SETTINGS_KEY, saved);
      setFlash(t('Saved'));
      // Saved with the account (the server adds it to every chat and to Live voice): the copy this device kept stops being sent.
      if ('preferences' in patch) setPrefs({ personalAbout: '', personalInstructions: '', personalWork: '' });
    },
  });

  if (settings.isPending) return <Skeleton shape="list" />;
  if (settings.isError) return <StateView level={2} kind="error" title={t('Your settings didn’t load')} action={<button type="button" className="ax-chip is-primary" onClick={() => void settings.refetch()}>{t('Try again')}</button>} />;
  const data = settings.data;
  return (
    <>
      <Preferences saved={data.preferences} busy={save.isPending} onSave={(preferences) => save.mutate({ preferences })} />
      <ReplyLanguage />
      <Styles data={data} onPick={(style) => save.mutate({ style })} onStyles={(customStyles, style) => save.mutate(style === undefined ? { customStyles } : { customStyles, style })} />
      <Note text={error ?? flash} kind={error ? 'error' : 'info'} />
    </>
  );
}

function Preferences({ saved, busy, onSave }: { saved: string; busy: boolean; onSave: (text: string) => void }): ReactNode {
  const t = useT();
  const legacy = usePrefs((s) => legacyPreferences(s));
  const brought = !saved && !!legacy;
  const [draft, setDraft] = useState(saved || legacy);
  // A save from elsewhere (another tab, a refetch) shows here when nothing is being typed.
  useEffect(() => { setDraft((d) => (d === '' || d === legacy ? saved || legacy : d)); }, [saved, legacy]);
  const dirty = draft.trim() !== saved.trim();
  return (
    <Group title={t('Your preferences')} intro={t('What VinaX AI should know about you and how you like replies. Used in every chat.')}>
      <textarea
        aria-label={t('Your preferences')} className="axs-input axs-textarea" rows={6} value={draft} maxLength={AI_SETTINGS_LIMITS.preferences}
        placeholder={t('For example: I teach Carnatic music. Keep answers short and use simple words.')}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="axs-actions">
        <span className="axs-count" aria-live="off">{draft.length} / {AI_SETTINGS_LIMITS.preferences}</span>
        <button type="button" className="ax-chip is-primary" disabled={!dirty || busy} onClick={() => onSave(draft)}>{t('Save')}</button>
      </div>
      {brought && <p className="axs-intro">{t('We brought over what you set on this device before. Save to keep it with your account.')}</p>}
    </Group>
  );
}

/** The language every reply is written in (this device; Auto = the language you write in). */
function ReplyLanguage(): ReactNode {
  const t = useT();
  const id = useId();
  const value = usePrefs((s) => s.replyLanguage);
  const setPrefs = usePrefs((s) => s.set);
  const known = value === 'auto' || REPLY_LANGUAGES.some((l) => l.code === value);
  return (
    <Group title={t('Reply language')}>
      <div className="axs-field">
        <span className="axs-row-hint" id={`${id}-h`}>{t('Replies are written in this language. Auto answers in the language you write in.')}</span>
        <select className="axs-input" aria-label={t('Reply language')} aria-describedby={`${id}-h`} value={known ? value : 'auto'} onChange={(e) => setPrefs({ replyLanguage: e.target.value })}>
          <option value="auto">{t('Auto')}</option>
          {REPLY_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{languageLabel(l)}</option>)}
        </select>
      </div>
    </Group>
  );
}

function Styles({ data, onPick, onStyles }: { data: AiSettings; onPick: (style: string) => void; onStyles: (list: CustomStyle[], style?: string) => void }): ReactNode {
  const t = useT();
  const name = useId();
  const [editing, setEditing] = useState<CustomStyle | 'new' | null>(null);
  const full = data.customStyles.length >= AI_SETTINGS_LIMITS.styles;
  const all = [...BUILTIN_STYLES.map((s) => ({ id: s.id, name: t(s.name), text: t(s.text), custom: false })), ...data.customStyles.map((s) => ({ ...s, custom: true }))];
  return (
    <Group title={t('Reply style')} intro={t('How replies are written in every chat. To use another style in one chat, pick it from Style in the + menu.')}>
      <div className="axs-styles" role="radiogroup" aria-label={t('Reply style')}>
        {all.map((s) => (
          <div key={s.id} className={s.id === data.style ? 'axs-style is-on' : 'axs-style'}>
            <label className="axs-style-pick">
              <input type="radio" name={name} checked={s.id === data.style} onChange={() => onPick(s.id)} />
              <span className="axs-style-text">
                <span className="axs-row-label">{s.name}</span>
                <span className="axs-row-hint">{s.text}</span>
              </span>
            </label>
            {s.custom && (
              <button type="button" className="ax-chip axs-small" onClick={() => setEditing(data.customStyles.find((c) => c.id === s.id) ?? null)} aria-label={t('Edit {name}', { name: s.name })}>{t('Edit')}</button>
            )}
          </div>
        ))}
      </div>
      {editing ? (
        <StyleEditor
          style={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSave={(s) => {
            const list = editing === 'new' ? [...data.customStyles, s] : data.customStyles.map((c) => (c.id === s.id ? s : c));
            onStyles(list);
            setEditing(null);
          }}
          onDelete={editing === 'new' ? undefined : () => {
            onStyles(data.customStyles.filter((c) => c.id !== (editing as CustomStyle).id), data.style === (editing as CustomStyle).id ? 'normal' : undefined);
            setEditing(null);
          }}
        />
      ) : (
        <button type="button" className="ax-chip" disabled={full} onClick={() => setEditing('new')}>{full ? t('You have 20 styles') : t('Create a style')}</button>
      )}
    </Group>
  );
}

function StyleEditor({ style, onSave, onCancel, onDelete }: { style: CustomStyle | null; onSave: (s: CustomStyle) => void; onCancel: () => void; onDelete?: () => void }): ReactNode {
  const t = useT();
  const [name, setName] = useState(style?.name ?? '');
  const [text, setText] = useState(style?.text ?? '');
  const ok = name.trim().length > 0 && text.trim().length > 0;
  return (
    <form className="axs-editor" aria-label={style ? t('Edit style') : t('New style')} onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ id: style?.id ?? '', name: name.trim(), text: text.trim() }); }}>
      <label className="axs-field">
        <span className="axs-row-label">{t('Style name')}</span>
        <input className="axs-input" value={name} maxLength={AI_SETTINGS_LIMITS.styleName} onChange={(e) => setName(e.target.value)} placeholder={t('For example: Plain words')} autoFocus />
      </label>
      <label className="axs-field">
        <span className="axs-row-label">{t('How should replies sound?')}</span>
        <textarea className="axs-input axs-textarea" rows={4} value={text} maxLength={AI_SETTINGS_LIMITS.styleText} onChange={(e) => setText(e.target.value)} placeholder={t('For example: Short sentences, no lists, warm and direct.')} />
      </label>
      <div className="axs-actions">
        {onDelete && <ConfirmButton label={t('Delete style')} confirmLabel={t('Delete')} onConfirm={onDelete} />}
        <span className="ax-grow" />
        <button type="button" className="ax-chip" onClick={onCancel}>{t('Cancel')}</button>
        <button type="submit" className="ax-chip is-primary" disabled={!ok}>{t('Save style')}</button>
      </div>
    </form>
  );
}
