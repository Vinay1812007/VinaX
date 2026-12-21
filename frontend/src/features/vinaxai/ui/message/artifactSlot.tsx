/**
 * VinaX AI replies — where an artifact sits in a reply. The renderer never
 * shows an artifact as inline code: it calls the function in this context
 * with the artifact and the reply's id. The default is a plain titled card;
 * the artifacts panel provides the real one (`<ArtifactSlot.Provider>` in
 * ui/AiApp.tsx).
 */
import { createContext, type ReactNode } from 'react';
import { CodeIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import type { Artifact } from '../../engine/artifacts';

const KIND: Record<Artifact['type'], string> = {
  code: 'Code', html: 'Page', svg: 'Picture', mermaid: 'Diagram', markdown: 'Document', react: 'App', csv: 'Table', slides: 'Slides',
};

function DefaultCard({ artifact }: { artifact: Artifact }): ReactNode {
  const t = useT();
  return (
    <div className="axm-artifact" role="group" aria-label={artifact.title}>
      <span className="axm-artifact-icon" aria-hidden="true"><CodeIcon className="ax-ico" /></span>
      <span className="axm-artifact-text">
        <span className="axm-artifact-title">{artifact.title}</span>
        <span className="axm-artifact-meta">{artifact.incomplete ? t('Writing…') : t(KIND[artifact.type])}</span>
      </span>
    </div>
  );
}

export const defaultCard = (a: Artifact): ReactNode => <DefaultCard artifact={a} />;

export const ArtifactSlot = createContext<(a: Artifact, messageId: string) => ReactNode>(defaultCard);
