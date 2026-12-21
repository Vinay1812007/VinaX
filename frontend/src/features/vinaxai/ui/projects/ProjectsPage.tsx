/**
 * VinaX AI — projects (/vinaxai/projects): each keeps chats, files and
 * instructions together. Starred first, then the most recently changed.
 * "New project" opens a short form (name and an optional description).
 */
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderIcon, PlusIcon, StarIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { createProject, listProjects, patchProject, projectNotice, PROJECT_LIMITS, PROJECTS_KEY } from '../../engine/api';
import type { Project } from '../../engine/types';
import { Skeleton, StateView } from '../StateView';
import { codeOf, sortProjects, useAction } from './common';
import '@/styles/pages/vinaxai-projects.css';

function NewProjectForm({ onCancel }: { onCancel(): void }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const ids = { name: useId(), description: useId() };
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const create = useAction({
    mutationFn: () => createProject({ name: name.trim(), description: description.trim() || null }),
    onMutate: () => setNotice(null),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: PROJECTS_KEY });
      navigate(`/vinaxai/project/${r.project.id}`);
    },
    onError: (e) => setNotice(projectNotice(codeOf(e))),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || create.isPending) return;
    create.mutate();
  };
  return (
    <form className="axp-card axp-stack" onSubmit={submit} aria-labelledby="axp-new-title">
      <h2 className="axp-h2" id="axp-new-title">{t('New project')}</h2>
      <div className="axp-field">
        <label className="axp-label" htmlFor={ids.name}>{t('Name')}</label>
        <input id={ids.name} className="axp-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={PROJECT_LIMITS.name} required autoFocus placeholder={t('For example: Exam revision')} />
      </div>
      <div className="axp-field">
        <label className="axp-label" htmlFor={ids.description}>{t('Description (optional)')}</label>
        <textarea id={ids.description} className="axp-input axp-textarea is-short" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={PROJECT_LIMITS.description} rows={2} placeholder={t('What is this project for?')} />
      </div>
      {notice && <p className="axp-notice" role="alert">{notice}</p>}
      <div className="axp-actions">
        <button type="submit" className="ax-chip is-primary" disabled={!name.trim() || create.isPending}>{create.isPending ? t('Creating…') : t('Create project')}</button>
        <button type="button" className="ax-chip" onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </form>
  );
}

export function ProjectsPage(): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const list = useQuery({ queryKey: PROJECTS_KEY, queryFn: listProjects, staleTime: 15_000 });
  const items = sortProjects(Array.isArray(list.data?.items) ? list.data.items : []);
  const star = useAction({
    mutationFn: (p: Project) => patchProject(p.id, { starred: !p.starred }),
    onMutate: async (p) => {
      setNotice(null);
      await qc.cancelQueries({ queryKey: PROJECTS_KEY });
      qc.setQueryData<{ items: Project[] }>(PROJECTS_KEY, (old) => old && { items: old.items.map((x) => (x.id === p.id ? { ...x, starred: !p.starred } : x)) });
    },
    onError: (e) => setNotice(projectNotice(codeOf(e))),
    onSettled: () => void qc.invalidateQueries({ queryKey: PROJECTS_KEY }),
  });

  return (
    <div className="ax-page">
      <section className="ax-page-inner" aria-labelledby="axp-projects-title">
        <div className="axp-page-head">
          <h1 className="ax-page-title axp-title" id="axp-projects-title">{t('Projects')}</h1>
          {!creating && items.length > 0 && (
            <button type="button" className="ax-chip is-primary" onClick={() => setCreating(true)}><PlusIcon className="ax-ico-sm" />{t('New project')}</button>
          )}
        </div>
        {creating && <NewProjectForm onCancel={() => setCreating(false)} />}
        {notice && <p className="axp-notice" role="alert">{notice}</p>}
        {list.isPending ? <Skeleton shape="list" />
          : list.isError ? <StateView level={2} kind="error" title={t('Projects didn’t load.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void list.refetch()}>{t('Try again')}</button>} />
          : !items.length ? (!creating && (
            <StateView level={2} kind="empty" title={t('No projects yet')} body={t('A project keeps chats, files and instructions together, so every chat in it starts with what it needs.')}
              action={<button type="button" className="ax-chip is-primary" onClick={() => setCreating(true)}><PlusIcon className="ax-ico-sm" />{t('New project')}</button>} />
          ))
          : (
            <ul className="axp-grid">
              {items.map((p) => (
                <li key={p.id} className="axp-tile">
                  <Link to={`/vinaxai/project/${p.id}`} className="axp-tile-main">
                    <span className="axp-tile-name"><FolderIcon className="ax-ico-sm" />{p.name}</span>
                    {p.description && <span className="axp-tile-desc">{p.description}</span>}
                    <span className="axp-row-meta">
                      {typeof p.chatCount === 'number' ? (p.chatCount === 1 ? t('1 chat') : t('{n} chats', { n: p.chatCount })) : t('Updated {date}', { date: new Date(p.updatedAt).toLocaleDateString() })}
                    </span>
                  </Link>
                  <button type="button" className={p.starred ? 'ax-icon-btn axp-star is-on' : 'ax-icon-btn axp-star'} aria-pressed={p.starred} aria-label={t('Star {name}', { name: p.name })} onClick={() => star.mutate(p)}>
                    <StarIcon className="ax-ico-sm" filled={p.starred} />
                  </button>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
