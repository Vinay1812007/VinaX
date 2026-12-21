/**
 * VinaX AI artifacts — a document or a slide, drawn by the page: headings,
 * paragraphs, lists, quotes, rules, tables, fenced code and inline bold,
 * italic, code and links. Everything becomes React elements (never HTML
 * strings), and only http(s) and mailto links are kept, so nothing in a
 * document can run.
 */
import type { ReactNode } from 'react';

export type Block =
  | { t: 'h'; level: number; text: string }
  | { t: 'p'; text: string }
  | { t: 'ul' | 'ol'; items: string[]; start: number }
  | { t: 'quote'; text: string }
  | { t: 'code'; text: string }
  | { t: 'hr' }
  | { t: 'table'; rows: string[][] };

const cells = (line: string): string[] => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** A document as blocks (the sandbox's mdBlocks reads it the same way). */
export function mdBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith(fence[1])) body.push(lines[i++]);
      i++;
      out.push({ t: 'code', text: body.join('\n') });
      continue;
    }
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) { out.push({ t: 'h', level: h[1].length, text: h[2] }); i++; continue; }
    if (/^ {0,3}([-*_])( *\1){2,} *$/.test(line)) { out.push({ t: 'hr' }); i++; continue; }
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const rows = [cells(line)];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      out.push({ t: 'table', rows });
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push({ t: 'quote', text: body.join(' ') });
      continue;
    }
    const li = /^\s*([-*+]|(\d+)[.)])\s+/.exec(line);
    if (li) {
      const ordered = !!li[2];
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
        if (m && /\d/.test(m[1]) === ordered) { items.push(m[2]); i++; }
        else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) { items[items.length - 1] += ' ' + lines[i].trim(); i++; }
        else break;
      }
      out.push({ t: ordered ? 'ol' : 'ul', items, start: ordered ? Number(li[2]) : 1 });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*>|\s*([-*+]|\d+[.)])\s|\s{0,3}(`{3,}|~{3,}))/.test(lines[i])) para.push(lines[i++].trim());
    if (!para.length) { para.push(line.trim()); i++; }
    out.push({ t: 'p', text: para.join(' ') });
  }
  return out;
}

const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

/** Inline bold, italic, code and links as React nodes. */
export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`+)([^`]+?)\1|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let pos = 0;
  let k = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > pos) out.push(text.slice(pos, m.index));
    if (m[2] != null) out.push(<code key={k++}>{m[2]}</code>);
    else if (m[3] != null || m[4] != null) out.push(<strong key={k++}>{inline(m[3] ?? m[4])}</strong>);
    else if (m[5] != null || m[6] != null) out.push(<em key={k++}>{inline(m[5] ?? m[6])}</em>);
    else if (m[7] != null) out.push(SAFE_LINK.test(m[8]) ? <a key={k++} href={m[8]} target="_blank" rel="noopener noreferrer">{inline(m[7])}</a> : m[7]);
    pos = m.index + m[0].length;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

function BlockView({ b }: { b: Block }): ReactNode {
  switch (b.t) {
    case 'h': {
      // Headings inside a document sit under the page's own headings.
      const Tag = (`h${Math.min(6, b.level + 1)}`) as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      return <Tag>{inline(b.text)}</Tag>;
    }
    case 'p': return <p>{inline(b.text)}</p>;
    case 'ul': return <ul>{b.items.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>;
    case 'ol': return <ol start={b.start}>{b.items.map((x, i) => <li key={i}>{inline(x)}</li>)}</ol>;
    case 'quote': return <blockquote>{inline(b.text)}</blockquote>;
    case 'code': return <pre><code>{b.text}</code></pre>;
    case 'hr': return <hr />;
    case 'table': {
      const [head, ...rows] = b.rows;
      return (
        <div className="ax-art-tablewrap" tabIndex={0}>
          <table>
            <thead><tr>{head.map((c, i) => <th key={i} scope="col">{inline(c)}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
  }
}

export function MiniMarkdown({ text, className }: { text: string; className?: string }): ReactNode {
  return <div className={className ?? 'ax-art-doc'}>{mdBlocks(text).map((b, i) => <BlockView key={i} b={b} />)}</div>;
}
