/**
 * VinaX AI — Settings → Capabilities → Skills, the way Claude's Skills
 * section works: "Use skills automatically", the skills that come with
 * VinaX (a switch each, kept on this device), the listener's own skills
 * (a switch, Edit, Download as SKILL.md, Remove; kept with the account),
 * "Create skill" (name, description, trigger words, instructions), "Upload a
 * skill" (a SKILL.md file with name / description front matter) and "Add from
 * GitHub" (a link to a skill on GitHub, or an install command such as
 * `npx skills add NVIDIA/skills --skill rag-eval`; the Worker fetches the
 * SKILL.md and the form opens filled in, to read before saving).
 * In a chat, a skill is used when the message matches it, when it is picked
 * in the + menu, or with /its-name (skills.ts).
 */
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/store/toastStore';
import { addSkill, AiError, deleteSkill, importSkill, listSkills, patchSkill, skillNotice, SKILLS_KEY, type Skill, type SkillFields } from './api';
import { ConfirmDialog } from './ConfirmDialog';
import { DownloadIcon, SkillIcon, TrashIcon } from './icons';
import { usePrefs } from './prefs';
import { parseSkillMd, skillMd, slashName, type SkillDraft } from './skills';

function Switch({ on, label, sub, disabled, onToggle }: { on: boolean; label: string; sub?: string; disabled?: boolean; onToggle(): void }): ReactNode {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} className="vx-ai-setting-switch" onClick={onToggle}>
      <span className="vx-ai-menu-text">
        <span>{label}</span>
        {sub && <span className="vx-ai-opt-sub">{sub}</span>}
      </span>
      <span className={`vx-ai-switch${on ? ' is-on' : ''}`} aria-hidden />
    </button>
  );
}

const EMPTY: SkillDraft = { name: '', description: '', triggers: '', instructions: '' };

/** Create or edit a skill. */
function SkillForm({ initial, editing, busy, error, onCancel, onSave }: { initial: SkillDraft; editing: boolean; busy: boolean; error: string | null; onCancel(): void; onSave(d: SkillDraft): void }): ReactNode {
  const [d, setD] = useState<SkillDraft>(initial);
  const set = (patch: Partial<SkillDraft>) => setD((x) => ({ ...x, ...patch }));
  const submit = (e: FormEvent) => { e.preventDefault(); onSave(d); };
  return (
    <form className="vx-ai-conn-form vx-ai-skill-form" onSubmit={submit} aria-label={editing ? `Edit ${initial.name}` : 'Create skill'}>
      <div className="vx-ai-field">
        <label htmlFor="vx-ai-skill-name">Name</label>
        <input id="vx-ai-skill-name" type="text" required maxLength={64} value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Meeting notes" autoComplete="off" aria-describedby="vx-ai-skill-name-hint" />
        <small id="vx-ai-skill-name-hint">{d.name.trim() ? `In a chat, type /${slashName(d.name)} to use it.` : 'A short name, two to four words.'}</small>
      </div>
      <div className="vx-ai-field">
        <label htmlFor="vx-ai-skill-desc">Description</label>
        <input id="vx-ai-skill-desc" type="text" required maxLength={300} value={d.description} onChange={(e) => set({ description: e.target.value })} placeholder="Turns rough meeting notes into minutes with decisions and action items." autoComplete="off" />
      </div>
      <div className="vx-ai-field">
        <label htmlFor="vx-ai-skill-triggers">When to use it</label>
        <input id="vx-ai-skill-triggers" type="text" maxLength={500} value={d.triggers} onChange={(e) => set({ triggers: e.target.value })} placeholder="meeting notes, minutes, action items" autoComplete="off" aria-describedby="vx-ai-skill-triggers-hint" />
        <small id="vx-ai-skill-triggers-hint">Words or phrases, separated by commas. A message that uses one picks this skill.</small>
      </div>
      <div className="vx-ai-field">
        <label htmlFor="vx-ai-skill-ins">Instructions</label>
        <textarea id="vx-ai-skill-ins" required rows={9} maxLength={20_000} value={d.instructions} onChange={(e) => set({ instructions: e.target.value })} placeholder={'1. Start with the decisions made.\n2. Then the action items as a table: owner, task, due date.\n3. Keep it under one page.'} aria-describedby="vx-ai-skill-ins-hint" />
        <small id="vx-ai-skill-ins-hint">What VinaX AI should do, step by step: the format, what to always or never do. {d.instructions.length.toLocaleString('en-IN')} / 20,000</small>
      </div>
      {error && <p className="vx-ai-conn-err" role="alert">{error}</p>}
      <div className="vx-ai-dialog-row">
        <button type="button" className="vx-ai-chip" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="vx-ai-chip is-primary" disabled={busy}>{busy ? 'Saving…' : 'Save skill'}</button>
      </div>
    </form>
  );
}

function download(s: Skill): void {
  const url = URL.createObjectURL(new Blob([skillMd(s)], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slashName(s.name)}-SKILL.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function OwnRow({ s, onEdit, onRemove }: { s: Skill; onEdit(): void; onRemove(): void }): ReactNode {
  const qc = useQueryClient();
  const enable = useMutation({
    mutationFn: (enabled: boolean) => patchSkill(s.id, { enabled }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SKILLS_KEY }),
    onError: (e) => toast(skillNotice(e instanceof AiError ? e.code : 'x')),
  });
  return (
    <li className={`vx-ai-conn${s.enabled ? '' : ' is-off'}`}>
      <div className="vx-ai-conn-main">
        <SkillIcon className="w-4 h-4 vx-ai-conn-icon" />
        <div className="vx-ai-conn-text">
          <span className="vx-ai-conn-name">{s.name} <span className="vx-ai-skill-slash">/{slashName(s.name)}</span></span>
          <span className="vx-ai-conn-sub">{s.description}</span>
        </div>
      </div>
      <div className="vx-ai-conn-row">
        <Switch on={s.enabled} disabled={enable.isPending} label="On" onToggle={() => enable.mutate(!s.enabled)} />
        <div className="vx-ai-conn-actions">
          <button type="button" className="vx-ai-chip" onClick={onEdit} aria-label={`Edit ${s.name}`}>Edit</button>
          <button type="button" className="vx-ai-chip" onClick={() => download(s)} aria-label={`Download ${s.name} as SKILL.md`}><DownloadIcon className="w-4 h-4" /> Download</button>
          <button type="button" className="vx-ai-chip vx-ai-settings-danger" onClick={onRemove} aria-label={`Remove ${s.name}`}><TrashIcon className="w-4 h-4" /> Remove</button>
        </div>
      </div>
    </li>
  );
}

export function SkillsSettings(): ReactNode {
  const qc = useQueryClient();
  const prefs = usePrefs();
  const list = useQuery({ queryKey: SKILLS_KEY, queryFn: listSkills, staleTime: 60_000 });
  const [form, setForm] = useState<{ id: string | null; draft: SkillDraft } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toRemove, setToRemove] = useState<Skill | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [github, setGithub] = useState<string | null>(null);
  const [githubError, setGithubError] = useState<string | null>(null);
  const fromGithub = useMutation({
    mutationFn: (source: string) => importSkill(source),
    onSuccess: (r) => {
      const draft = parseSkillMd(r.text);
      if (!draft.instructions.trim()) { setGithubError('That SKILL.md has no instructions in it.'); return; }
      const folder = r.url.split('/').slice(-2, -1)[0] ?? '';
      setGithub(null); setGithubError(null); setError(null);
      setForm({ id: null, draft: { ...EMPTY, ...draft, name: draft.name || folder, instructions: `${draft.instructions}\n\n(Added from ${r.url})`.slice(0, 20_000) } });
    },
    onError: (e) => setGithubError(skillNotice(e instanceof AiError ? e.code : 'x')),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: SKILLS_KEY });
  const save = useMutation({
    mutationFn: ({ id, draft }: { id: string | null; draft: SkillDraft }) => {
      const fields: SkillFields = { name: draft.name.trim(), description: draft.description.trim(), instructions: draft.instructions, triggers: draft.triggers };
      return id ? patchSkill(id, fields) : addSkill(fields);
    },
    onSuccess: (r, v) => { void refresh(); setForm(null); setError(null); toast(v.id ? `${r.skill.name} saved` : `${r.skill.name} added. Type /${slashName(r.skill.name)} in a chat to use it.`); },
    onError: (e) => setError(skillNotice(e instanceof AiError ? e.code : 'x')),
  });
  const remove = useMutation({
    mutationFn: (s: Skill) => deleteSkill(s.id),
    onSuccess: (_r, s) => { void refresh(); toast(`${s.name} removed`); },
    onError: (e) => toast(skillNotice(e instanceof AiError ? e.code : 'x')),
  });
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 64_000) { toast('That file is too large for a skill (64 KB at most).'); return; }
    const draft = parseSkillMd(await f.text());
    if (!draft.instructions.trim()) { toast('That file has no instructions in it.'); return; }
    setError(null);
    setForm({ id: null, draft: { ...EMPTY, ...draft, name: draft.name || f.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]?SKILL$/i, '') } });
  };
  const toggleBuiltin = (id: string) => {
    const off = prefs.skillsOff.includes(id) ? prefs.skillsOff.filter((x) => x !== id) : [...prefs.skillsOff, id];
    prefs.set({ skillsOff: off });
  };

  if (list.isPending) return <p className="vx-ai-settings-note">Loading skills…</p>;
  if (list.isError || !list.data || !Array.isArray(list.data.items) || !Array.isArray(list.data.builtin)) return <p className="vx-ai-settings-note">Couldn’t load your skills right now.</p>;
  const d = list.data;
  return (
    <>
      <p className="vx-ai-settings-note">Skills are instructions VinaX AI follows for one kind of task, like writing a report or building a slide deck. It uses a skill when your message calls for one, when you pick it in the + menu, or when you type /its-name. A reply shows the skill it used.</p>
      <Switch on={prefs.skillsAuto} label="Use skills automatically" sub="Off: only the skills you pick by hand or with /name" onToggle={() => prefs.set({ skillsAuto: !prefs.skillsAuto })} />
      <h4 className="vx-ai-conn-h">Your skills</h4>
      {d.items.length ? (
        <ul className="vx-ai-conn-list">
          {d.items.map((s) => (
            <OwnRow
              key={s.id}
              s={s}
              onEdit={() => { setError(null); setForm({ id: s.id, draft: { name: s.name, description: s.description, triggers: s.triggers.join(', '), instructions: s.instructions } }); }}
              onRemove={() => setToRemove(s)}
            />
          ))}
        </ul>
      ) : !form && <p className="vx-ai-settings-note">No skills of your own yet. Create one, upload a SKILL.md file, or ask VinaX AI to “create a skill” and it will write one with you.</p>}
      {form ? (
        <SkillForm key={form.id ?? 'new'} editing={!!form.id} initial={form.draft} busy={save.isPending} error={error} onCancel={() => { setForm(null); setError(null); }} onSave={(draft) => save.mutate({ id: form.id, draft })} />
      ) : d.items.length < d.max && (
        <div className="vx-ai-skill-add">
          <button type="button" className="vx-ai-chip is-primary" onClick={() => { setError(null); setForm({ id: null, draft: EMPTY }); }}>
            <SkillIcon className="w-4 h-4" /> Create skill
          </button>
          <button type="button" className="vx-ai-chip" onClick={() => file.current?.click()}>Upload a skill</button>
          <button type="button" className="vx-ai-chip" onClick={() => { setGithubError(null); setGithub(''); }} aria-expanded={github !== null}>Add from GitHub</button>
          <input ref={file} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden aria-label="Upload a SKILL.md file" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      )}
      {github !== null && !form && (
        <form className="vx-ai-conn-form" aria-label="Add a skill from GitHub" onSubmit={(e) => { e.preventDefault(); if (github.trim()) fromGithub.mutate(github.trim()); }}>
          <div className="vx-ai-field">
            <label htmlFor="vx-ai-skill-gh">GitHub link or install command</label>
            <input id="vx-ai-skill-gh" type="text" inputMode="url" autoComplete="off" maxLength={500} value={github} onChange={(e) => setGithub(e.target.value)} placeholder="npx skills add NVIDIA/skills --skill rag-eval" aria-describedby="vx-ai-skill-gh-hint" />
            <small id="vx-ai-skill-gh-hint">A skill’s SKILL.md file or folder on GitHub, or an install command from a skills catalogue such as build.nvidia.com/agentic-tools. You can read and change it before it is saved. Files the skill points to (references, scripts) are not added.</small>
          </div>
          {githubError && <p className="vx-ai-conn-err" role="alert">{githubError}</p>}
          <div className="vx-ai-dialog-row">
            <button type="button" className="vx-ai-chip" onClick={() => { setGithub(null); setGithubError(null); }} disabled={fromGithub.isPending}>Cancel</button>
            <button type="submit" className="vx-ai-chip is-primary" disabled={fromGithub.isPending || !github.trim()}>{fromGithub.isPending ? 'Fetching…' : 'Fetch skill'}</button>
          </div>
        </form>
      )}
      <h4 className="vx-ai-conn-h">Skills from VinaX</h4>
      {d.builtin.map((b) => (
        <Switch key={b.id} on={!prefs.skillsOff.includes(b.id)} label={`${b.name}  /${b.id}`} sub={b.description} onToggle={() => toggleBuiltin(b.id)} />
      ))}
      {toRemove && (
        <ConfirmDialog
          title={`Remove ${toRemove.name}?`}
          body="VinaX AI will stop using it. Download it first if you may want it back."
          confirm="Remove"
          onCancel={() => setToRemove(null)}
          onConfirm={() => { const s = toRemove; setToRemove(null); remove.mutate(s); }}
        />
      )}
    </>
  );
}
