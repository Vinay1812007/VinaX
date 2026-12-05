/**
 * VinaX AI — renders a reply's Markdown (GFM: headings, lists, tables, task
 * lists, strikethrough, fenced code). Model output is untrusted:
 *   - raw HTML is never rendered; it is shown as text,
 *   - only http(s) and mailto links survive, opening in a new tab with
 *     rel="noopener noreferrer nofollow",
 *   - images are never loaded from arbitrary hosts; they show as links.
 * Maths ($inline$, $$display$$) renders with KaTeX, loaded the first time
 * a reply has a dollar sign (math.ts); prices stay prices (mathText.ts).
 * Citation chips arrive with web search (README.md (VinaX AI)).
 */
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeBlock, copyText } from './CodeBlock';
import { tableToCsv, type TreeNode } from './tableCsv';
import { CopyIcon } from './icons';
import { PlaylistCard } from './PlaylistCard';
import { QuestionsBlock, QuizBlock } from './ChoiceBlocks';
import { escapeCurrency, normalizeMathDelimiters } from './mathText';
import { remarkCitations } from './citations';
import { CitationChip } from './Sources';
import type { Source } from './types';

type Plugin = NonNullable<Options['remarkPlugins']>[number];
type MathPlugins = { remarkMath: Plugin; rehypeKatex: Plugin };
let mathPlugins: MathPlugins | null = null;
let mathLoading: Promise<MathPlugins | null> | null = null;
const loadMath = (): Promise<MathPlugins | null> => {
  mathLoading ??= import('./math')
    .then((m) => (mathPlugins = { remarkMath: m.remarkMath as Plugin, rehypeKatex: m.rehypeKatex as Plugin }))
    .catch(() => null);
  return mathLoading;
};

/** The maths plugins once a text needs them (null until then, or when they failed to load). */
function useMath(text: string): MathPlugins | null {
  const wanted = text.includes('$');
  const [plugins, setPlugins] = useState<MathPlugins | null>(mathPlugins);
  useEffect(() => {
    if (!wanted || plugins) return;
    let live = true;
    void loadMath().then((p) => { if (live && p) setPlugins(p); }).catch(() => undefined);
    return () => { live = false; };
  }, [wanted, plugins]);
  return wanted ? plugins : null;
}

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
}

/** remark plugin: HTML in the Markdown becomes plain text. */
export function remarkHtmlAsText() {
  const walk = (node: MdNode, inFlow: boolean): void => {
    const kids = node.children;
    if (!kids) return;
    node.children = kids.map((child) => {
      if (child.type !== 'html') {
        walk(child, child.type === 'root' || child.type === 'blockquote' || child.type === 'listItem');
        return child;
      }
      const text: MdNode = { type: 'text', value: child.value ?? '' };
      return inFlow ? { type: 'paragraph', children: [text] } : text;
    });
  };
  return (tree: MdNode) => walk(tree, true);
}

/** Only web and mail links; everything else (javascript:, data:, relative paths) is dropped. */
export function safeUrl(url: string): string {
  const u = url.trim();
  return /^(https?:\/\/|mailto:)/i.test(u) ? u : '';
}

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: { className?: unknown };
  children?: HastNode[];
}
const textOf = (n: HastNode | undefined): string => (!n ? '' : n.type === 'text' ? n.value ?? '' : (n.children ?? []).map(textOf).join(''));

const components: Components = {
  a: ({ href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: ({ src, alt }) => {
    const url = typeof src === 'string' ? src : '';
    return url ? (
      <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="vx-ai-imglink">
        {alt || url}
      </a>
    ) : (
      <span>{alt}</span>
    );
  },
  pre: ({ node }) => {
    const code = (node as HastNode | undefined)?.children?.find((c) => c.tagName === 'code');
    const cls = code?.properties?.className;
    const lang = (Array.isArray(cls) ? cls.map(String) : []).find((c) => c.startsWith('language-'))?.slice(9) ?? '';
    // 2.0 — a playlist VinaX AI wrote becomes a card you can play or save (PlaylistCard.tsx).
    if (lang.toLowerCase() === 'vinax-playlist') return <PlaylistCard text={textOf(code)} />;
    // 2026-11-16 — clarifying questions and quizzes become cards you click (ChoiceBlocks.tsx).
    if (lang.toLowerCase() === 'questions') return <QuestionsBlock text={textOf(code)} />;
    if (lang.toLowerCase() === 'quiz') return <QuizBlock text={textOf(code)} />;
    return <CodeBlock code={textOf(code).replace(/\n$/, '')} lang={lang.toLowerCase()} />;
  },
  // A table carries "Copy as CSV" in its corner (tableCsv.ts), the way a code block carries Copy.
  table: ({ node, children }) => (
    <div className="vx-ai-table-wrap">
      <div className="vx-ai-table" tabIndex={0}>
        <table>{children}</table>
      </div>
      <button type="button" className="vx-ai-table-csv" onClick={() => void copyText(tableToCsv((node ?? { type: 'root' }) as TreeNode), 'Table copied as CSV')} aria-label="Copy table as CSV" title="Copy as CSV">
        <CopyIcon className="w-3.5 h-3.5" />
        <span>CSV</span>
      </button>
    </div>
  ),
};

const remarkPlugins = [remarkGfm, remarkHtmlAsText];

export const Markdown = memo(function Markdown({ text: raw, sources }: { text: string; sources?: Source[] }): ReactNode {
  // \( … \) and \[ … \] become $ … $ and $$ … $$ first, so every model's maths renders.
  const text = useMemo(() => normalizeMathDelimiters(raw), [raw]);
  const math = useMath(text);
  const count = sources?.length ?? 0;
  const base: Options['remarkPlugins'] = math ? [remarkGfm, math.remarkMath, remarkHtmlAsText] : remarkPlugins;
  const remark: Options['remarkPlugins'] = count ? [...(base ?? []), [remarkCitations, { count }]] : base;
  const withCites: Components = useMemo(() => (count
    ? {
      ...components,
      sup: ({ node, children, ...rest }) => {
        const n = Number((node as { properties?: { dataCite?: unknown } } | undefined)?.properties?.dataCite);
        const src = n ? sources?.find((x) => x.n === n) : undefined;
        return src ? <CitationChip source={src} /> : <sup {...rest}>{children}</sup>;
      },
    }
    : components), [count, sources]);
  const rehype: Options['rehypePlugins'] = math ? [[math.rehypeKatex as never, { throwOnError: false, strict: 'ignore', trust: false, maxSize: 20, maxExpand: 200 }]] : undefined;
  return (
    <div className="vx-ai-md">
      <ReactMarkdown remarkPlugins={remark} rehypePlugins={rehype} components={withCites} urlTransform={safeUrl}>
        {math ? escapeCurrency(text) : text}
      </ReactMarkdown>
    </div>
  );
});
