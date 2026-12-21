/**
 * VinaX AI replies — what the Markdown chunk asks the page to draw: fenced
 * blocks (a playlist card, question and quiz cards, or code), tables with
 * Copy as CSV, and citation chips.
 */
import type { ReactNode } from 'react';
import { CopyIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { tableToCsv, type TreeNode } from '../../engine/tableCsv';
import type { Source } from '../../engine/types';
import { QuestionsBlock, QuizBlock } from './ChoiceBlocks';
import { CitationChip } from './Citations';
import { CodeBlock } from './CodeBlock';
import { copyText } from './copy';
import type { MarkdownParts } from './Markdown';
import { PlaylistCard } from './PlaylistCard';

function Table({ node, children }: { node: TreeNode; children: ReactNode }): ReactNode {
  const t = useT();
  return (
    <div className="axm-table">
      <div className="axm-table-scroll" tabIndex={0} role="region" aria-label={t('Table')}>
        <table>{children}</table>
      </div>
      <button type="button" className="axm-tool axm-table-csv" onClick={() => void copyText(tableToCsv(node), 'Table copied as CSV')}>
        <CopyIcon className="ax-ico-xs" /><span>{t('Copy as CSV')}</span>
      </button>
    </div>
  );
}

export const PARTS: MarkdownParts = {
  block: (lang, body) => {
    if (lang === 'vinax-playlist') return <PlaylistCard text={body} />;
    if (lang === 'questions') return <QuestionsBlock text={body} />;
    if (lang === 'quiz') return <QuizBlock text={body} />;
    return <CodeBlock code={body} lang={lang} />;
  },
  table: (node, children) => <Table node={node}>{children}</Table>,
  cite: (source: Source) => <CitationChip source={source} />,
  loadMath: () => import('../../engine/math'),
};
