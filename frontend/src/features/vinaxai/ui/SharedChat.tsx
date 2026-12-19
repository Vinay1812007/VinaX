/**
 * VinaX AI — a shared chat (/vinaxai/share/:shareId), open signed out.
 * Being rebuilt with the conversation view; until then it says so calmly.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '@/i18n';
import { StateView } from './StateView';

export function SharedChat(): ReactNode {
  const t = useT();
  return (
    <div className="ax ax-shared">
      <h1 className="sr-only">{t('Shared chat')}</h1>
      <StateView kind="empty" title={t('Shared chat')} body={t('This part of VinaX AI is being rebuilt. Your saved work is safe.')} action={<Link to="/vinaxai" className="ax-chip is-primary">{t('Open VinaX AI')}</Link>} />
    </div>
  );
}
