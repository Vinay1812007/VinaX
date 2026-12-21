/**
 * VinaX AI replies — the Markdown renderer, loaded as its own chunk the
 * first time a reply shows. Until it is in (or if it cannot load: a reload
 * tries again), the text shows as plain paragraphs. A reply being written
 * is cut into blocks (text.ts streamBlocks): finished blocks are memoised, so each frame
 * parses only the block still growing.
 */
import { lazy, memo, Suspense, type ComponentType, type ReactNode } from 'react';
import type { Source } from '../../engine/types';
import type { MarkdownParts } from './Markdown';
import { PARTS } from './parts';
import { streamBlocks } from './text';

/** Plain paragraphs, keeping line breaks: before the renderer has loaded, or if it cannot. */
const Plain = memo(function Plain({ text }: { text: string; sources?: Source[]; parts?: MarkdownParts }): ReactNode {
  return <>{text.split(/\n{2,}/).filter((p) => p.trim()).map((p, i) => <p key={i} className="axm-plain">{p}</p>)}</>;
});

/** The renderer's chunk; a failed load falls back to plain paragraphs. */
type MarkdownView = ComponentType<{ text: string; sources?: Source[]; parts: MarkdownParts }>;
const loadMarkdown = (): Promise<{ default: MarkdownView }> => import('./Markdown')
  .then((m) => ({ default: m.Markdown }))
  .catch(() => ({ default: Plain }));

const View = lazy(loadMarkdown);

interface Props { text: string; sources?: Source[]; streaming?: boolean }

export const Md = memo(function Md({ text, sources, streaming }: Props): ReactNode {
  return (
    <div className="axm-md">
      <Suspense fallback={<Plain text={text} />}>
        {streaming ? streamBlocks(text).map((b, i) => <View key={i} text={b} sources={sources} parts={PARTS} />) : <View text={text} sources={sources} parts={PARTS} />}
      </Suspense>
    </div>
  );
});
