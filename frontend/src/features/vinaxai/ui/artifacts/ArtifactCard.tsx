/**
 * VinaX AI artifacts — the card a reply shows for an artifact (README.md
 * (VinaX AI) "Artifacts"): its title, its kind and which version it is.
 * Pressing it opens the artifact in the panel (and pressing the open one
 * closes it); the open one is marked. While the reply is still writing it,
 * the card says so.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { CodeIcon, FilmIcon, GlobeIcon, GridIcon, ListIcon, SparkleIcon, WaveIcon, WriteIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import type { Artifact, ArtifactType } from '../../engine/artifacts';
import { KIND_NAME } from '../../engine/gallery';
import { firstTab, pickVersion, usePanel } from './panelStore';

export type Versions = Map<string, Array<{ messageId: string; artifact: Artifact }>>;

/** Every artifact of the thread on screen, by id, oldest version first (ArtifactHost provides it). */
export const ArtifactVersions = createContext<Versions>(new Map());

export const KIND_ICON: Record<ArtifactType, (p: { className?: string }) => ReactNode> = {
  html: GlobeIcon, react: GridIcon, svg: SparkleIcon, mermaid: WaveIcon, markdown: WriteIcon, csv: ListIcon, slides: FilmIcon, code: CodeIcon,
};

/** "Document", "Table", "Code · Python": what a card calls an artifact's kind. */
export function useKindLabel(): (a: { type?: ArtifactType; kind?: ArtifactType; language: string | null }) => string {
  const t = useT();
  return (a) => {
    const kind = a.kind ?? a.type ?? 'code';
    if (kind !== 'code' || !a.language) return t(KIND_NAME[kind]);
    const lang = a.language.trim();
    return `${t('Code')} · ${lang.length <= 3 ? lang.toUpperCase() : lang.slice(0, 1).toUpperCase() + lang.slice(1)}`;
  };
}

export function ArtifactCard({ artifact, messageId }: { artifact: Artifact; messageId: string }): ReactNode {
  const t = useT();
  const kindLabel = useKindLabel();
  const versions = useContext(ArtifactVersions).get(artifact.id) ?? [];
  const at = versions.findIndex((v) => v.messageId === messageId);
  const open = usePanel((s) => s.open);
  const show = usePanel((s) => s.show);
  const close = usePanel((s) => s.close);
  const selected = !!open && open.id === artifact.id && at >= 0 && pickVersion(versions, open.messageId) === at;
  const Icon = KIND_ICON[artifact.type];
  const sub = artifact.incomplete
    ? t('Writing…')
    : versions.length > 1 && at >= 0 ? `${kindLabel(artifact)} · ${t('Version {n}', { n: at + 1 })}` : kindLabel(artifact);
  return (
    <button
      type="button"
      className={`ax-art-card${selected ? ' is-open' : ''}${artifact.incomplete ? ' is-writing' : ''}`}
      aria-pressed={selected}
      onClick={() => (selected ? close() : show(artifact.id, messageId, { tab: firstTab(artifact) }))}
    >
      <span className="ax-art-card-icon"><Icon className="ax-ico" /></span>
      <span className="ax-art-card-text">
        <span className="ax-art-card-title">{artifact.title}</span>
        <span className="ax-art-card-sub">{sub}</span>
      </span>
    </button>
  );
}

/** The card for the reply renderer's artifact slot (AiApp provides it). */
export const renderArtifactCard = (artifact: Artifact, messageId: string): ReactNode => <ArtifactCard artifact={artifact} messageId={messageId} />;
