/**
 * VinaX AI replies — Markdown (GFM: headings, lists, tables, task lists,
 * strikethrough, fenced code). Its own chunk, loaded by LazyMarkdown.tsx.
 * Model output is untrusted:
 *   - raw HTML is never rendered; it shows as text,
 *   - only http(s) and mailto links survive, opening in a new tab,
 *   - images are never loaded from other hosts; they show as links.
 * Maths ($…$, $$…$$, \(…\), \[…\]) renders once KaTeX has loaded
 * (engine/math.ts, loaded through parts the first time a text has a dollar sign), and
 * prices stay prices (engine/mathText.ts). [n] markers become citation
 * chips when the reply has sources. Code blocks, tables and citation chips
 * are drawn by the parts passed in (parts.tsx): this chunk imports no app
 * module, so loading it never reshapes the first-load chunks.
 */
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { remarkCitations } from '../../engine/citations';
import { escapeCurrency, normalizeMathDelimiters } from '../../engine/mathText';
import type { TreeNode } from '../../engine/tableCsv';
import type { Source } from '../../engine/types';

/** What the page draws itself: fenced blocks (code and cards), tables, citation chips. */
export interface MarkdownParts {
  block(lang: string, body: string): ReactNode;
  table(node: TreeNode, children: ReactNode): ReactNode;
  cite(source: Source): ReactNode;
  /** The maths module (engine/math.ts: remark-math, KaTeX and its CSS). */
  loadMath(): Promise<{ remarkMath: unknown; renderMath(tex: string, display: boolean): string }>;
}

/** Only web and mail links; everything else (javascript:, data:, relative paths) is dropped. */
export function safeUrl(url: string): string {
  const u = url.trim();
  return /^(https?:\/\/|mailto:)/i.test(u) ? u : '';
}

type Plugin = NonNullable<Options['remarkPlugins']>[number];
type MathPlugins = { remarkMath: Plugin; renderMath(tex: string, display: boolean): string };
let mathPlugins: MathPlugins | null = null;
let mathLoading: Promise<MathPlugins | null> | null = null;
const loadMath = (load: MarkdownParts['loadMath']): Promise<MathPlugins | null> => {
  mathLoading ??= load()
    .then((m) => (mathPlugins = { remarkMath: m.remarkMath as Plugin, renderMath: m.renderMath }))
    .catch(() => {
      mathLoading = null;
      return null;
    });
  return mathLoading;
};

/** The maths plugins once a text needs them (null until then, or when they failed to load). */
function useMath(text: string, load: MarkdownParts['loadMath']): MathPlugins | null {
  const wanted = text.includes('$');
  const [plugins, setPlugins] = useState<MathPlugins | null>(mathPlugins);
  useEffect(() => {
    if (!wanted || plugins) return;
    let live = true;
    void loadMath(load).then((p) => { if (live && p) setPlugins(p); }).catch(() => undefined);
    return () => { live = false; };
  }, [wanted, plugins, load]);
  return wanted ? plugins : null;
}

interface MdNode { type: string; value?: string; children?: MdNode[] }

/** remark plugin: HTML in the Markdown becomes plain text. */
export function remarkHtmlAsText() {
  const walk = (node: MdNode, inFlow: boolean): void => {
    if (!node.children) return;
    node.children = node.children.map((child) => {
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

interface HastNode { type: string; tagName?: string; value?: string; properties?: { className?: unknown; dataCite?: unknown }; children?: HastNode[] }
const textOf = (n: HastNode | undefined): string => (!n ? '' : n.type === 'text' ? n.value ?? '' : (n.children ?? []).map(textOf).join(''));

function ImageLink({ src, alt }: { src?: unknown; alt?: string }): ReactNode {
  const url = typeof src === 'string' ? src : '';
  return url ? <a href={url} target="_blank" rel="noopener noreferrer nofollow">{alt || url}</a> : <span>{alt}</span>;
}

function componentsFor(parts: MarkdownParts, sources: Source[] | undefined, math: MathPlugins | null): Components {
  const classes = (n: HastNode | undefined): string[] => { const c = n?.properties?.className; return Array.isArray(c) ? c.map(String) : []; };
  return {
    a: ({ href, children }) => (href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a> : <span>{children}</span>),
    img: ({ src, alt }) => <ImageLink src={src} alt={alt} />,
    pre: ({ node }) => {
      const code = (node as HastNode | undefined)?.children?.find((c) => c.tagName === 'code');
      const cls = code?.properties?.className;
      const lang = ((Array.isArray(cls) ? cls.map(String) : []).find((c) => c.startsWith('language-'))?.slice(9) ?? '').toLowerCase();
      const body = textOf(code).replace(/\n$/, '');
      // KaTeX escapes the formula itself and trust is off: its output is safe to insert.
      if (math && lang === 'math') return <div className="axm-math-display" dangerouslySetInnerHTML={{ __html: math.renderMath(body, true) }} />;
      return parts.block(lang, body);
    },
    code: ({ node, children, ...rest }) => (math && classes(node as HastNode).includes('math-inline')
      ? <span className="axm-math" dangerouslySetInnerHTML={{ __html: math.renderMath(textOf(node as HastNode), false) }} />
      : <code {...rest}>{children}</code>),
    table: ({ node, children }) => parts.table((node ?? { type: 'root' }) as TreeNode, children),
    sup: ({ node, children, ...rest }) => {
      const n = Number((node as HastNode | undefined)?.properties?.dataCite);
      const src = n ? sources?.find((x) => x.n === n) : undefined;
      return src ? parts.cite(src) : <sup {...rest}>{children}</sup>;
    },
  };
}

export const Markdown = memo(function Markdown({ text: raw, sources, parts }: { text: string; sources?: Source[]; parts: MarkdownParts }): ReactNode {
  const text = useMemo(() => normalizeMathDelimiters(raw), [raw]);
  const math = useMath(text, parts.loadMath);
  const count = sources?.length ?? 0;
  const remark = useMemo<Options['remarkPlugins']>(() => {
    const base: Plugin[] = math ? [remarkGfm, math.remarkMath, remarkHtmlAsText] : [remarkGfm, remarkHtmlAsText];
    return count ? [...base, [remarkCitations, { count }] as Plugin] : base;
  }, [math, count]);
  const components = useMemo(() => componentsFor(parts, sources, math), [parts, sources, math]);
  return (
    <ReactMarkdown remarkPlugins={remark} components={components} urlTransform={safeUrl}>
      {math ? escapeCurrency(text) : text}
    </ReactMarkdown>
  );
});

export default Markdown;
