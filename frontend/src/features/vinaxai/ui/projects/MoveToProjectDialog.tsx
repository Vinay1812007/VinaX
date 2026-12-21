/**
 * VinaX AI — move a chat into a project, to another one, or out of projects
 * (the chat menu's "Move to project"). A chat in a project follows its
 * instructions and reads its files from the next message on.
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, FolderIcon } from '../aiIcons';
import { useT } from '@/i18n';
import { listProjects, patchConversation, projectNotice, PROJECTS_KEY } from '../../engine/api';
import { useChatStore } from '../../engine/store';
import { codeOf, useAction } from './common';
import { Dialog } from '../Dialog';
import '@/styles/pages/vinaxai-projects.css';

export function MoveToProjectDialog({ conversationId, currentProjectId, open, onClose }: { conversationId: string; currentProjectId: string | null; open: boolean; onClose(): void }): ReactNode {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t('Move to project')} closeButton>
      {open && <MoveBody conversationId={conversationId} currentProjectId={currentProjectId} onDone={onClose} />}
    </Dialog>
  );
}

function MoveBody({ conversationId, currentProjectId, onDone }: { conversationId: string; currentProjectId: string | null; onDone(): void }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const list = useQuery({ queryKey: PROJECTS_KEY, queryFn: listProjects, staleTime: 15_000 });
  const projects = Array.isArray(list.data?.items) ? list.data.items : [];
  const move = useAction({
    mutationFn: (projectId: string | null) => patchConversation(conversationId, { projectId }),
    onMutate: () => setNotice(null),
    onSuccess: (_r, projectId) => {
      const chat = useChatStore.getState();
      if (chat.conversationId === conversationId) chat.dispatch({ type: 'project', projectId });
      void qc.invalidateQueries({ queryKey: ['vinaxai'] });
      onDone();
    },
    onError: (e) => setNotice(projectNotice(codeOf(e))),
  });

  const option = (id: string | null, name: string, key: string) => {
    const current = id === currentProjectId;
    return (
      <li key={key}>
        <button type="button" className="axp-option" aria-current={current || undefined} disabled={move.isPending} onClick={() => (current ? onDone() : move.mutate(id))}>
          <FolderIcon className="ax-ico-sm" />
          <span className="axp-row-title">{name}</span>
          {current && <><CheckIcon className="ax-ico-sm" /><span className="sr-only">{t('Current')}</span></>}
        </button>
      </li>
    );
  };

  return (
    <div className="axp-stack">
      {list.isPending ? <p className="axp-muted" role="status">{t('Loading')}</p>
        : list.isError ? (
          <div className="axp-inline-state" role="alert">
            <span>{t('Projects didn’t load.')}</span>
            <button type="button" className="ax-chip" onClick={() => void list.refetch()}>{t('Try again')}</button>
          </div>
        )
        : !projects.length ? (
          <p className="axp-muted">{t('You have no projects yet.')} <Link to="/vinaxai/projects" className="axp-link" onClick={onDone}>{t('Make a project')}</Link></p>
        )
        : (
          <ul className="axp-options">
            {projects.map((p) => option(p.id, p.name, p.id))}
            {currentProjectId && option(null, t('No project'), 'none')}
          </ul>
        )}
      {move.isPending && <p className="axp-muted" role="status">{t('Moving…')}</p>}
      {notice && <p className="axp-notice" role="alert">{notice}</p>}
    </div>
  );
}
