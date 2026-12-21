/**
 * VinaX AI — one project (/vinaxai/project/:projectId): its name and
 * description, the instructions every chat in it follows, the files every
 * chat in it can read, and its chats. "New chat in this project" opens an
 * empty chat that starts in the project. Deleting asks what happens to the chats.
 */
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChatsIcon, FolderIcon, NewChatIcon, PlusIcon, ShareIcon, StarIcon, WriteIcon, XIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { AiError, deleteProject, getProject, patchProject, projectNotice, PROJECT_LIMITS, PROJECTS_KEY } from '../../engine/api';
import { ACCEPT, removeUpload } from '../../engine/files';
import type { ConversationSummary, KnowledgeFile, ProjectDetail } from '../../engine/types';
import { CONVERSATIONS_KEY } from '../Sidebar';
import { Skeleton, StateView } from '../StateView';
import { codeOf, formatSize, projectKey, startChatInProject, useAction } from './common';
import { Dialog } from './Dialog';
import { knowledgeError, knowledgeRefusal, uploadKnowledge } from './knowledge';
import { MoveToProjectDialog } from './MoveToProjectDialog';
import { ShareDialog } from './ShareDialog';
import '@/styles/pages/vinaxai-projects.css';

function DetailsForm({ detail, onDone }: { detail: ProjectDetail; onDone(): void }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const ids = { name: useId(), description: useId() };
  const [name, setName] = useState(detail.project.name);
  const [description, setDescription] = useState(detail.project.description ?? '');
  const [notice, setNotice] = useState<string | null>(null);
  const save = useAction({
    mutationFn: () => patchProject(detail.project.id, { name: name.trim(), description: description.trim() || null }),
    onMutate: () => setNotice(null),
    onSuccess: (r) => {
      qc.setQueryData<ProjectDetail>(projectKey(detail.project.id), (old) => old && { ...old, project: { ...old.project, ...r.project } });
      void qc.invalidateQueries({ queryKey: PROJECTS_KEY });
      onDone();
    },
    onError: (e) => setNotice(projectNotice(codeOf(e))),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (name.trim() && !save.isPending) save.mutate(); };
  return (
    <form className="axp-card axp-stack" onSubmit={submit} aria-label={t('Edit name and description')}>
      <div className="axp-field">
        <label className="axp-label" htmlFor={ids.name}>{t('Name')}</label>
        <input id={ids.name} className="axp-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={PROJECT_LIMITS.name} required autoFocus />
      </div>
      <div className="axp-field">
        <label className="axp-label" htmlFor={ids.description}>{t('Description (optional)')}</label>
        <textarea id={ids.description} className="axp-input axp-textarea is-short" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={PROJECT_LIMITS.description} rows={2} />
      </div>
      {notice && <p className="axp-notice" role="alert">{notice}</p>}
      <div className="axp-actions">
        <button type="submit" className="ax-chip is-primary" disabled={!name.trim() || save.isPending}>{save.isPending ? t('Saving…') : t('Save')}</button>
        <button type="button" className="ax-chip" onClick={onDone}>{t('Cancel')}</button>
      </div>
    </form>
  );
}

function Instructions({ detail }: { detail: ProjectDetail }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const id = useId();
  const saved = detail.project.instructions ?? '';
  const [text, setText] = useState(saved);
  const [status, setStatus] = useState<'idle' | 'saved'>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const editing = text !== saved;
  // A change saved elsewhere shows here, unless you have unsaved edits.
  const last = useRef(saved);
  useEffect(() => {
    const before = last.current;
    last.current = saved;
    setText((cur) => (cur === before ? saved : cur));
  }, [saved]);
  const save = useAction({
    mutationFn: () => patchProject(detail.project.id, { instructions: text.trim() || null }),
    onMutate: () => { setNotice(null); setStatus('idle'); },
    onSuccess: (r) => {
      qc.setQueryData<ProjectDetail>(projectKey(detail.project.id), (old) => old && { ...old, project: { ...old.project, ...r.project } });
      setText(r.project.instructions ?? '');
      setStatus('saved');
    },
    onError: (e) => setNotice(projectNotice(codeOf(e))),
  });
  return (
    <section className="axp-section" aria-labelledby={`${id}-h`}>
      <h2 className="axp-h2" id={`${id}-h`}>{t('Instructions')}</h2>
      <p className="axp-muted" id={`${id}-hint`}>{t('Every chat in this project follows these. For example: how to answer, what to keep in mind, which language to use.')}</p>
      <label className="sr-only" htmlFor={id}>{t('Project instructions')}</label>
      <textarea id={id} className="axp-input axp-textarea" value={text} aria-describedby={`${id}-hint ${id}-count`} maxLength={PROJECT_LIMITS.instructions} rows={6}
        onChange={(e) => { setText(e.target.value); setStatus('idle'); }} placeholder={t('Add instructions for this project')} />
      <div className="axp-actions is-split">
        <span className="axp-row-meta" id={`${id}-count`}>{t('{n} of {max} characters', { n: text.length.toLocaleString(), max: PROJECT_LIMITS.instructions.toLocaleString() })}</span>
        <span className="axp-actions">
          {status === 'saved' && !editing && <span className="axp-ok" role="status">{t('Saved')}</span>}
          {editing && <button type="button" className="ax-chip" onClick={() => { setText(saved); setNotice(null); }} disabled={save.isPending}>{t('Undo changes')}</button>}
          <button type="button" className="ax-chip is-primary" onClick={() => save.mutate()} disabled={!editing || save.isPending}>{save.isPending ? t('Saving…') : t('Save instructions')}</button>
        </span>
      </div>
      {notice && <p className="axp-notice" role="alert">{notice}</p>}
    </section>
  );
}

interface Uploading { key: string; name: string }
let seq = 0;

function Files({ detail }: { detail: ProjectDetail }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const files = Array.isArray(detail.files) ? detail.files : [];
  const maxFiles = detail.limits?.files ?? PROJECT_LIMITS.files;
  const maxChars = detail.limits?.chars ?? PROJECT_LIMITS.chars;
  const usedChars = detail.limits?.usedChars ?? 0;
  const refresh = () => qc.invalidateQueries({ queryKey: projectKey(detail.project.id) });

  const add = (list: FileList | File[]) => {
    const why: string[] = [];
    let count = files.length + uploading.length;
    for (const file of [...list]) {
      const refused = knowledgeRefusal(file, count, maxFiles);
      if (refused) { why.push(refused); continue; }
      count += 1;
      const key = `k${++seq}`;
      setUploading((u) => [...u, { key, name: file.name }]);
      void uploadKnowledge(file, detail.project.id)
        .catch((e: unknown) => setNotices((n) => [...n, knowledgeError(e instanceof AiError ? e.code : 'failed', file.name)]))
        .finally(() => { setUploading((u) => u.filter((x) => x.key !== key)); void refresh(); });
    }
    setNotices(why);
  };
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) add(e.target.files);
    e.target.value = '';
  };
  const remove = async (f: KnowledgeFile) => {
    setRemoving(f.id);
    await removeUpload(f.id);
    qc.setQueryData<ProjectDetail>(projectKey(detail.project.id), (old) => old && { ...old, files: old.files.filter((x) => x.id !== f.id), limits: { ...old.limits, usedChars: Math.max(0, old.limits.usedChars - f.chars) } });
    setRemoving(null);
    void refresh();
  };
  const full = files.length + uploading.length >= maxFiles;
  const pct = Math.min(100, Math.round((usedChars / maxChars) * 100));

  return (
    <section className="axp-section" aria-labelledby="axp-files-h"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); add(e.dataTransfer.files); } }}>
      <div className="axp-section-head">
        <h2 className="axp-h2" id="axp-files-h">{t('Files')}</h2>
        <button type="button" className="ax-chip" onClick={() => input.current?.click()} disabled={full}><PlusIcon className="ax-ico-sm" />{t('Add files')}</button>
        <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={pick} aria-label={t('Add files')} />
      </div>
      <p className="axp-muted">{t('Every chat in this project can read these. Text, code, PDF and image files.')}</p>
      <p className="axp-row-meta">
        {t('{n} of {max} files', { n: files.length, max: maxFiles })} · {t('{pct}% of the space for file text used', { pct })}
      </p>
      {(files.length > 0 || uploading.length > 0) ? (
        <ul className="axp-rows">
          {files.map((f) => (
            <li key={f.id} className="axp-row">
              <span className="axp-row-main is-static">
                <span className="axp-row-title">{f.name}</span>
                <span className="axp-row-meta">{formatSize(f.size)}{f.pages ? ` · ${f.pages === 1 ? t('1 page') : t('{n} pages', { n: f.pages })}` : ''}</span>
              </span>
              <button type="button" className="ax-icon-btn" onClick={() => void remove(f)} disabled={removing === f.id} aria-label={t('Remove {name}', { name: f.name })}><XIcon className="ax-ico-sm" /></button>
            </li>
          ))}
          {uploading.map((u) => (
            <li key={u.key} className="axp-row" aria-busy="true">
              <span className="axp-row-main is-static">
                <span className="axp-row-title">{u.name}</span>
                <span className="axp-row-meta">{t('Adding…')}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="axp-muted axp-empty">{t('No files yet. Add notes, documents or code the chats should know about.')}</p>}
      {notices.map((n, i) => <p key={i} className="axp-notice" role="alert">{n}</p>)}
    </section>
  );
}

function Chats({ chats, projectId }: { chats: ConversationSummary[]; projectId: string }): ReactNode {
  const t = useT();
  const [share, setShare] = useState<string | null>(null);
  const [move, setMove] = useState<string | null>(null);
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  return (
    <section className="axp-section" aria-labelledby="axp-chats-h">
      <h2 className="axp-h2" id="axp-chats-h">{t('Chats')}</h2>
      {!chats.length ? <p className="axp-muted axp-empty">{t('No chats in this project yet.')}</p> : (
        <ul className="axp-rows">
          {chats.map((c) => {
            const title = c.title || t('New chat');
            return (
              <li key={c.id} className="axp-row">
                <Link to={`/vinaxai/c/${c.id}`} className="axp-row-main">
                  <span className="axp-row-title"><ChatsIcon className="ax-ico-sm" />{title}</span>
                  <span className="axp-row-meta">{fmt.format(new Date(c.updatedAt))}</span>
                </Link>
                <button type="button" className="ax-icon-btn" onClick={() => setShare(c.id)} aria-label={t('Share {title}', { title })}><ShareIcon className="ax-ico-sm" /></button>
                <button type="button" className="ax-icon-btn" onClick={() => setMove(c.id)} aria-label={t('Move {title} to another project', { title })}><FolderIcon className="ax-ico-sm" /></button>
              </li>
            );
          })}
        </ul>
      )}
      <ShareDialog conversationId={share ?? ''} open={!!share} onClose={() => setShare(null)} />
      <MoveToProjectDialog conversationId={move ?? ''} currentProjectId={projectId} open={!!move} onClose={() => setMove(null)} />
    </section>
  );
}

function DeleteDialog({ detail, open, onClose }: { detail: ProjectDetail; open: boolean; onClose(): void }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [chats, setChats] = useState<'keep' | 'delete'>('keep');
  const [notice, setNotice] = useState<string | null>(null);
  const n = Array.isArray(detail.chats) ? detail.chats.length : 0;
  const del = useAction({
    mutationFn: () => deleteProject(detail.project.id, chats),
    onMutate: () => setNotice(null),
    onSuccess: () => {
      qc.removeQueries({ queryKey: projectKey(detail.project.id) });
      void qc.invalidateQueries({ queryKey: PROJECTS_KEY });
      void qc.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
      navigate('/vinaxai/projects', { replace: true });
    },
    onError: (e) => setNotice(projectNotice(codeOf(e))),
  });
  return (
    <Dialog open={open} onClose={onClose} title={t('Delete this project?')}>
      <div className="axp-stack">
        <p className="axp-muted">{t('Its instructions and files are deleted. This can’t be undone.')}</p>
        {n > 0 && (
          <fieldset className="axp-choices">
            <legend className="axp-label">{n === 1 ? t('What should happen to its chat?') : t('What should happen to its {n} chats?', { n })}</legend>
            <label className="axp-choice"><input type="radio" name="axp-chats" checked={chats === 'keep'} onChange={() => setChats('keep')} />{t('Keep them as ordinary chats')}</label>
            <label className="axp-choice"><input type="radio" name="axp-chats" checked={chats === 'delete'} onChange={() => setChats('delete')} />{t('Delete them too')}</label>
          </fieldset>
        )}
        {notice && <p className="axp-notice" role="alert">{notice}</p>}
        <div className="axp-actions">
          <button type="button" className="ax-chip axp-danger is-solid" onClick={() => del.mutate()} disabled={del.isPending}>{del.isPending ? t('Deleting…') : t('Delete project')}</button>
          <button type="button" className="ax-chip" onClick={onClose}>{t('Cancel')}</button>
        </div>
      </div>
    </Dialog>
  );
}

export function ProjectPage({ projectId }: { projectId: string }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const q = useQuery({
    queryKey: projectKey(projectId), queryFn: () => getProject(projectId), staleTime: 10_000,
    retry: (n, e) => !(e instanceof AiError && (e.status === 404 || e.status === 400)) && n < 1,
  });
  const star = useAction({
    mutationFn: (starred: boolean) => patchProject(projectId, { starred }),
    onMutate: (starred) => { setNotice(null); qc.setQueryData<ProjectDetail>(projectKey(projectId), (old) => old && { ...old, project: { ...old.project, starred } }); },
    onError: (e) => setNotice(projectNotice(codeOf(e))),
    onSettled: () => { void qc.invalidateQueries({ queryKey: projectKey(projectId) }); void qc.invalidateQueries({ queryKey: PROJECTS_KEY }); },
  });
  useEffect(() => { setEditing(false); setDeleting(false); }, [projectId]);

  if (q.isPending) return <Skeleton shape="list" />;
  if (q.isError) {
    const gone = q.error instanceof AiError && (q.error.status === 404 || q.error.status === 400);
    return gone
      ? <StateView kind="empty" title={t('This project isn’t available')} body={t('It may have been deleted.')} action={<Link to="/vinaxai/projects" className="ax-chip is-primary">{t('All projects')}</Link>} />
      : <StateView kind="error" title={t('This project didn’t load')} action={<button type="button" className="ax-chip is-primary" onClick={() => void q.refetch()}>{t('Try again')}</button>} />;
  }
  const detail = q.data;
  const p = detail.project;
  const chats = Array.isArray(detail.chats) ? detail.chats : [];
  const newChat = () => { startChatInProject(p.id); navigate('/vinaxai'); };

  return (
    <div className="ax-page">
      <section className="ax-page-inner axp-project" aria-labelledby="axp-project-title">
        <Link to="/vinaxai/projects" className="axp-back">{t('All projects')}</Link>
        {editing ? <DetailsForm detail={detail} onDone={() => setEditing(false)} /> : (
          <div className="axp-page-head">
            <div className="axp-head-text">
              <h1 className="ax-page-title axp-title" id="axp-project-title">{p.name}</h1>
              {p.description && <p className="axp-desc">{p.description}</p>}
            </div>
            <div className="axp-head-tools">
              <button type="button" className={p.starred ? 'ax-icon-btn axp-star is-on' : 'ax-icon-btn axp-star'} aria-pressed={p.starred} aria-label={t('Star {name}', { name: p.name })} onClick={() => star.mutate(!p.starred)}>
                <StarIcon className="ax-ico" filled={p.starred} />
              </button>
              <button type="button" className="ax-icon-btn" onClick={() => setEditing(true)} aria-label={t('Edit name and description')}><WriteIcon className="ax-ico" /></button>
            </div>
          </div>
        )}
        {editing && <h1 className="sr-only" id="axp-project-title">{p.name}</h1>}
        {notice && <p className="axp-notice" role="alert">{notice}</p>}
        <button type="button" className="axp-newchat" onClick={newChat}><NewChatIcon className="ax-ico" />{t('New chat in this project')}</button>
        <Instructions detail={detail} />
        <Files detail={detail} />
        <Chats chats={chats} projectId={p.id} />
        <div className="axp-section axp-danger-zone">
          <button type="button" className="ax-chip axp-danger" onClick={() => setDeleting(true)}>{t('Delete project')}</button>
        </div>
      </section>
      <DeleteDialog detail={detail} open={deleting} onClose={() => setDeleting(false)} />
    </div>
  );
}
