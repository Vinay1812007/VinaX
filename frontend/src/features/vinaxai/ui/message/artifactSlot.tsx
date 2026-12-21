/**
 * VinaX AI — how a reply shows an artifact: the renderer asks this slot for
 * each artifact segment (engine/artifacts.ts parseArtifacts). The default is
 * a plain titled card; AiApp provides the real one (ui/artifacts/ArtifactCard).
 */
import { createContext, type ReactNode } from 'react';
import type { Artifact } from '../../engine/artifacts';

const defaultCard = (a: Artifact): ReactNode => <div className="ax-art-card is-plain">{a.title}</div>;

export const ArtifactSlot = createContext<(a: Artifact, messageId: string) => ReactNode>(defaultCard);
