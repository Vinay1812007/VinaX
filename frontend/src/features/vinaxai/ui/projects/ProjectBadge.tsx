/**
 * VinaX AI — on a new chat that will start in a project ("New chat in this
 * project"), a small line naming the project, with a way out of it.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FolderIcon, XIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { listProjects, PROJECTS_KEY } from '../../engine/api';
import { useChatStore } from '../../engine/store';
import '@/styles/pages/vinaxai-projects.css';

export function ProjectBadge(): ReactNode {
  const t = useT();
  const projectId = useChatStore((s) => s.projectId);
  const dispatch = useChatStore((s) => s.dispatch);
  const list = useQuery({ queryKey: PROJECTS_KEY, queryFn: listProjects, staleTime: 60_000, enabled: !!projectId });
  if (!projectId) return null;
  const name = (Array.isArray(list.data?.items) ? list.data.items : []).find((p) => p.id === projectId)?.name ?? t('Project');
  return (
    <p className="axp-badge">
      <FolderIcon className="ax-ico-sm" />
      <span>{t('In project')}</span>
      <Link to={`/vinaxai/project/${projectId}`} className="axp-badge-name">{name}</Link>
      <button type="button" className="ax-icon-btn axp-badge-x" onClick={() => dispatch({ type: 'project', projectId: null })} aria-label={t('Start this chat outside the project')}><XIcon className="ax-ico-xs" /></button>
    </p>
  );
}
