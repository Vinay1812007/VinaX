/**
 * Settings → Capabilities: artifacts, web search by default, skills (the
 * built-in ones on or off, and your own: create, change, delete, add from a
 * link) and connectors (the built-in ones on or off, and your own servers:
 * add, read again, switch off, remove).
 */
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAction } from '../useAction';
import { useT } from '@/i18n';
import {
  addConnector, addSkill, AiError, CONNECTORS_KEY, connectorNotice, deleteConnector, deleteSkill, importSkill, listConnectors, listSkills, patchConnector, patchSkill,
  refreshConnector, SKILLS_KEY, skillNotice, type Skill, type SkillFields,
} from '../../engine/api';
import { usePrefs } from '../../engine/prefs';
import { parseSkillMd, type SkillDraft } from '../../engine/skills';
import type { Connector } from '../../engine/types';
import { Skeleton } from '../StateView';
import { Choice, ConfirmButton, Group, Note, SwitchRow, useFlash } from './controls';

export function CapabilitiesSection(): ReactNode {
  const t = useT();
  const artifacts = usePrefs((s) => s.artifacts);
  const webSearch = usePrefs((s) => s.webSearch);
  const set = usePrefs((s) => s.set);
  return (
    <>
      <Group title={t('Replies')}>
        <SwitchRow label={t('Artifacts')} hint={t('Pages, code, charts and documents open in their own panel next to the chat.')} checked={artifacts} onChange={(on) => set({ artifacts: on })} />
        <Choice
          label={t('Web search')} value={webSearch}
          options={[{ value: 'auto', label: t('When needed') }, { value: 'on', label: t('Always') }, { value: 'off', label: t('Never') }]}
          onChange={(v) => set({ webSearch: v })}
        />
      </Group>
      <Skills />
      <Connectors />
    </>
  );
}

// ---------------------------------------------------------------- skills --

function Skills(): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: SKILLS_KEY, queryFn: listSkills, staleTime: 5 * 60_000 });
  const skillsAuto = usePrefs((s) => s.skillsAuto);
  const skillsOff = usePrefs((s) => s.skillsOff);
  const set = usePrefs((s) => s.set);
  const [editing, setEditing] = useState<Skill | SkillDraft | null>(null);
  const [flash, setFlash] = useFlash();
  const [error, setError] = useState<string | null>(null);
  const job = useAction({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onMutate: () => setError(null),
    onError: (e) => setError(skillNotice(e instanceof AiError ? e.code : '')),
    onSettled: () => qc.invalidateQueries({ queryKey: SKILLS_KEY }),
  });
  const run = (fn: () => Promise<unknown>, done: string, after?: () => void) => job.mutate(fn, { onSuccess: () => { setFlash(done); after?.(); } });

  return (
    <Group title={t('Skills')} intro={t('Instructions VinaX AI follows for certain kinds of tasks.')}>
      <SwitchRow label={t('Use skills by themselves')} hint={t('VinaX AI picks a matching skill. Off: only when you pick one.')} checked={skillsAuto} onChange={(on) => set({ skillsAuto: on })} />
      {list.isPending ? <Skeleton shape="list" /> : list.isError ? <Note text={t('Skills didn’t load.')} kind="error" /> : (
        <>
          {list.data.builtin.length > 0 && <h4 className="axs-sub">{t('Built in')}</h4>}
          {list.data.builtin.map((b) => (
            <SwitchRow key={b.id} label={b.name} hint={b.description} checked={!skillsOff.includes(b.id)} onChange={(on) => set({ skillsOff: on ? skillsOff.filter((x) => x !== b.id) : [...skillsOff, b.id] })} />
          ))}
          <h4 className="axs-sub">{t('Your skills')}</h4>
          {list.data.items.length ? list.data.items.map((s) => (
            <div key={s.id} className="axs-skill">
              <SwitchRow label={s.name} hint={s.description} checked={s.enabled} onChange={(on) => run(() => patchSkill(s.id, { enabled: on }), on ? t('Switched on') : t('Switched off'))} />
              <button type="button" className="ax-chip axs-small" onClick={() => setEditing(s)} aria-label={t('Edit {name}', { name: s.name })}>{t('Edit')}</button>
            </div>
          )) : <p className="axs-empty">{t('No skills of your own yet.')}</p>}
          {editing ? (
            <SkillEditor
              skill={editing}
              busy={job.isPending}
              onCancel={() => setEditing(null)}
              onSave={(f) => run(() => ('id' in editing ? patchSkill(editing.id, f) : addSkill(f)), t('Saved'), () => setEditing(null))}
              onDelete={'id' in editing ? () => run(() => deleteSkill((editing as Skill).id), t('Deleted'), () => setEditing(null)) : undefined}
            />
          ) : (
            <div className="axs-actions">
              <button type="button" className="ax-chip" disabled={list.data.items.length >= list.data.max} onClick={() => setEditing({ name: '', description: '', triggers: '', instructions: '' })}>{t('Create a skill')}</button>
              <ImportSkill busy={job.isPending} onText={(text) => setEditing(parseSkillMd(text))} onError={(code) => setError(skillNotice(code))} />
            </div>
          )}
        </>
      )}
      <Note text={error ?? flash} kind={error ? 'error' : 'info'} />
    </Group>
  );
}

function ImportSkill({ busy, onText, onError }: { busy: boolean; onText: (text: string) => void; onError: (code: string) => void }): ReactNode {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(false);
  if (!open) return <button type="button" className="ax-chip" disabled={busy} onClick={() => setOpen(true)}>{t('Add from a link')}</button>;
  return (
    <form className="axs-inline axs-full" onSubmit={(e) => {
      e.preventDefault();
      if (!source.trim()) return;
      setLoading(true);
      importSkill(source.trim()).then((r) => { setOpen(false); setSource(''); onText(r.text); }, (err) => onError(err instanceof AiError ? err.code : '')).finally(() => setLoading(false));
    }}>
      <input className="axs-input" value={source} onChange={(e) => setSource(e.target.value)} aria-label={t('Link to a skill')} placeholder="https://github.com/…/SKILL.md" autoFocus />
      <button type="submit" className="ax-chip is-primary" disabled={loading || !source.trim()}>{loading ? t('Reading…') : t('Read')}</button>
      <button type="button" className="ax-chip" onClick={() => setOpen(false)}>{t('Cancel')}</button>
    </form>
  );
}

function SkillEditor({ skill, busy, onSave, onCancel, onDelete }: { skill: Skill | SkillDraft; busy: boolean; onSave: (f: SkillFields) => void; onCancel: () => void; onDelete?: () => void }): ReactNode {
  const t = useT();
  const [name, setName] = useState(skill.name);
  const [description, setDescription] = useState(skill.description);
  const [triggers, setTriggers] = useState(Array.isArray(skill.triggers) ? skill.triggers.join(', ') : skill.triggers);
  const [instructions, setInstructions] = useState(skill.instructions);
  const ok = name.trim() && description.trim() && instructions.trim();
  return (
    <form className="axs-editor" aria-label={'id' in skill ? t('Edit skill') : t('New skill')} onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ name: name.trim(), description: description.trim(), triggers: triggers.trim(), instructions: instructions.trim() }); }}>
      <label className="axs-field"><span className="axs-row-label">{t('Name')}</span><input className="axs-input" value={name} maxLength={64} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <label className="axs-field"><span className="axs-row-label">{t('When to use it')}</span><input className="axs-input" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} placeholder={t('One line, for example: Writing song lyrics in Telugu')} /></label>
      <label className="axs-field"><span className="axs-row-label">{t('Trigger words (optional)')}</span><input className="axs-input" value={triggers} maxLength={500} onChange={(e) => setTriggers(e.target.value)} placeholder={t('lyrics, verse, chorus')} /></label>
      <label className="axs-field"><span className="axs-row-label">{t('Instructions')}</span><textarea className="axs-input axs-textarea" rows={8} value={instructions} maxLength={20_000} onChange={(e) => setInstructions(e.target.value)} /></label>
      <div className="axs-actions">
        {onDelete && <ConfirmButton label={t('Delete skill')} confirmLabel={t('Delete')} onConfirm={onDelete} busy={busy} />}
        <span className="ax-grow" />
        <button type="button" className="ax-chip" onClick={onCancel}>{t('Cancel')}</button>
        <button type="submit" className="ax-chip is-primary" disabled={!ok || busy}>{t('Save skill')}</button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------ connectors --

function Connectors(): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: CONNECTORS_KEY, queryFn: listConnectors, staleTime: 60_000 });
  const on = usePrefs((s) => s.connectors);
  const set = usePrefs((s) => s.set);
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useFlash();
  const [error, setError] = useState<string | null>(null);
  const job = useAction({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onMutate: () => setError(null),
    onError: (e) => setError(e instanceof AiError ? connectorNotice(e.code, e.reason) : connectorNotice('')),
    onSettled: () => qc.invalidateQueries({ queryKey: CONNECTORS_KEY }),
  });
  const run = (fn: () => Promise<unknown>, done: string, after?: () => void) => job.mutate(fn, { onSuccess: () => { setFlash(done); after?.(); } });
  const toggle = (id: string, yes: boolean) => set({ connectors: yes ? [...on.filter((x) => x !== id), id] : on.filter((x) => x !== id) });

  return (
    <Group title={t('Connectors')} intro={t('Tools VinaX AI can use in a reply. Switch them on here or in the + menu.')}>
      {list.isPending ? <Skeleton shape="list" /> : list.isError ? <Note text={t('Connectors didn’t load.')} kind="error" /> : !list.data.enabled ? <p className="axs-empty">{t('Connectors are off right now.')}</p> : (
        <>
          {list.data.builtin.map((b) => (
            <SwitchRow key={b.id} label={b.name} hint={b.description} checked={on.includes(b.id)} onChange={(yes) => toggle(b.id, yes)} />
          ))}
          <h4 className="axs-sub">{t('Your connectors')}</h4>
          {list.data.items.length ? list.data.items.map((c) => (
            <ConnectorRow
              key={c.id} c={c} busy={job.isPending} on={on.includes(c.id)}
              onUse={(yes) => toggle(c.id, yes)}
              onEnabled={(yes) => run(() => patchConnector(c.id, { enabled: yes }), yes ? t('Switched on') : t('Switched off'))}
              onRefresh={() => run(() => refreshConnector(c.id), t('Tools read again'))}
              onRemove={() => { toggle(c.id, false); run(() => deleteConnector(c.id), t('Removed')); }}
            />
          )) : <p className="axs-empty">{t('No connectors of your own yet.')}</p>}
          {list.data.custom && (adding
            ? <AddConnector busy={job.isPending} onCancel={() => setAdding(false)} onAdd={(c) => run(() => addConnector(c), t('Connector added'), () => setAdding(false))} />
            : <button type="button" className="ax-chip" disabled={list.data.items.length >= list.data.max} onClick={() => setAdding(true)}>{t('Add a connector')}</button>)}
        </>
      )}
      <Note text={error ?? flash} kind={error ? 'error' : 'info'} />
    </Group>
  );
}

function ConnectorRow({ c, on, busy, onUse, onEnabled, onRefresh, onRemove }: { c: Connector; on: boolean; busy: boolean; onUse: (on: boolean) => void; onEnabled: (on: boolean) => void; onRefresh: () => void; onRemove: () => void }): ReactNode {
  const t = useT();
  return (
    <div className="axs-connector">
      <SwitchRow
        label={c.name}
        hint={c.enabled ? (c.lastError ? t('Last check failed. Try reading its tools again.') : t('{n} tools · {url}', { n: String(c.tools.length), url: c.url })) : t('Switched off')}
        checked={c.enabled && on} onChange={(yes) => { if (yes && !c.enabled) onEnabled(true); onUse(yes); }}
      />
      <div className="axs-actions">
        <button type="button" className="ax-chip axs-small" disabled={busy || !c.enabled} onClick={onRefresh} aria-label={t('Read tools again: {name}', { name: c.name })}>{t('Read tools again')}</button>
        {c.enabled && <button type="button" className="ax-chip axs-small" disabled={busy} onClick={() => onEnabled(false)} aria-label={t('Switch off {name}', { name: c.name })}>{t('Switch off')}</button>}
        <ConfirmButton label={t('Remove')} confirmLabel={t('Remove {name}', { name: c.name })} onConfirm={onRemove} busy={busy} />
      </div>
    </div>
  );
}

function AddConnector({ busy, onAdd, onCancel }: { busy: boolean; onAdd: (c: { name?: string; url: string; auth?: { token: string } }) => void; onCancel: () => void }): ReactNode {
  const t = useT();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  return (
    <form className="axs-editor" aria-label={t('Add a connector')} onSubmit={(e) => { e.preventDefault(); if (url.trim()) onAdd({ ...(name.trim() ? { name: name.trim() } : {}), url: url.trim(), ...(token.trim() ? { auth: { token: token.trim() } } : {}) }); }}>
      <label className="axs-field"><span className="axs-row-label">{t('Server address')}</span><input className="axs-input" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/mcp" autoFocus /></label>
      <label className="axs-field"><span className="axs-row-label">{t('Name (optional)')}</span><input className="axs-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
      <label className="axs-field"><span className="axs-row-label">{t('Key (optional)')}</span><input className="axs-input" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></label>
      <p className="axs-intro">{t('Only add servers you trust. Replies may send them parts of your chat.')}</p>
      <div className="axs-actions">
        <span className="ax-grow" />
        <button type="button" className="ax-chip" onClick={onCancel}>{t('Cancel')}</button>
        <button type="submit" className="ax-chip is-primary" disabled={busy || !url.trim()}>{busy ? t('Connecting…') : t('Add')}</button>
      </div>
    </form>
  );
}
