/**
 * VinaX AI — the artifacts in a reply, on the page (README.md (VinaX AI)
 * "Instructions, files, artifacts, images"). The same parser as the
 * Worker's (backend/worker/functions/_lib/ai/artifacts.ts): a fenced block
 * whose info string is the type, then `id=` and `title=`; the older shapes
 * (a titled html page, svg or mermaid block without an id, and the
 * `<artifact>` tag) still parse. Both are held to
 * shared/artifact-vectors.json (artifacts.test.ts here).
 */
import type { ChatMessage } from './types';

export type ArtifactType = 'code' | 'html' | 'svg' | 'mermaid' | 'markdown' | 'react' | 'csv' | 'slides';
export const ARTIFACT_TYPES: readonly ArtifactType[] = ['code', 'html', 'svg', 'mermaid', 'markdown', 'react', 'csv', 'slides'];

export interface Artifact {
  id: string;
  type: ArtifactType;
  title: string;
  /** The programming language of a code artifact; null for the other types. */
  language: string | null;
  content: string;
  /** The reply ended before the block closed. */
  incomplete: boolean;
}

export type Segment = { kind: 'text'; text: string } | { kind: 'artifact'; artifact: Artifact };

/** Fence languages with their own type. Every other language with an id is a code file. */
const TYPE_OF: Readonly<Record<string, ArtifactType>> = {
  html: 'html', svg: 'svg', mermaid: 'mermaid', markdown: 'markdown', md: 'markdown', csv: 'csv', slides: 'slides', react: 'react', jsx: 'react', tsx: 'react',
};
/** Blocks the page shows its own way; never artifacts. */
const NEVER = new Set(['vinax-playlist', 'questions', 'quiz', 'text', 'plaintext', 'txt', 'output', 'console', '']);
const DEFAULT_TITLE: Readonly<Record<ArtifactType, string>> = {
  html: 'Page', svg: 'Illustration', mermaid: 'Diagram', markdown: 'Document', csv: 'Table', slides: 'Slides', react: 'App', code: 'Code',
};
/** A whole page, not a snippet in a lesson: these tags, or a long block. */
const PAGE_HINT = /<!doctype|<html[\s>]|<body[\s>]|<head[\s>]|<script[\s>]|<style[\s>]|<canvas[\s>]/i;
const PAGE_LINES = 15;

export const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

const decode = (s: string): string => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

/** `key=value`, `key="value"` and `key='value'` pairs from a fence's info string or a tag. */
function attrs(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of header.matchAll(/([a-zA-Z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`]+))/g)) out[m[1].toLowerCase()] = (m[2] ?? m[3] ?? m[4] ?? '').trim();
  return out;
}

/** A title found in the content: an html or svg <title>, a Mermaid front-matter title, a document's first # heading. */
export function contentTitle(type: ArtifactType, content: string): string | null {
  if (type === 'mermaid') {
    const m = /^---\s*\n[\s\S]*?^\s*title:\s*["']?(.+?)["']?\s*$/m.exec(content) ?? /^\s*title\s+(.+?)\s*$/m.exec(content);
    return m ? decode(m[1]).slice(0, 80) : null;
  }
  if (type === 'markdown' || type === 'slides') {
    const m = /^#{1,2}\s+(.+?)\s*#*\s*$/m.exec(content);
    return m ? decode(m[1].replace(/[*_`]/g, '')).slice(0, 80) : null;
  }
  if (type === 'html' || type === 'svg') {
    const m = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(content);
    return m ? decode(m[1]).slice(0, 80) || null : null;
  }
  return null;
}

/** An html block that is a page (not a few lines of example markup); a block still arriving counts while it could be one. */
function isPage(content: string, incomplete: boolean): boolean {
  if (PAGE_HINT.test(content) || content.split('\n').length >= PAGE_LINES) return true;
  return incomplete && '<!doctype html>'.startsWith(content.trimStart().toLowerCase().slice(0, 15));
}

/** What an opening fence makes (`explicit`: its info string has an id), or null when it stays an ordinary code block. */
function fenceArtifact(info: string, body: string, incomplete: boolean): (Omit<Artifact, 'content' | 'incomplete'> & { explicit: boolean }) | null {
  const lang = (info.trim().split(/\s+/)[0] ?? '').toLowerCase();
  if (NEVER.has(lang) || lang.includes('=')) return null;
  const a = attrs(info.trim().replace(/^\S+/, ''));
  const type: ArtifactType = TYPE_OF[lang] ?? 'code';
  const explicit = !!a.id;
  // Without an id only the older visual blocks count: an html page, svg, mermaid.
  if (!explicit && !(type === 'svg' || type === 'mermaid' || (type === 'html' && isPage(body, incomplete)))) return null;
  const title = (a.title ? decode(a.title).slice(0, 80) : '') || contentTitle(type, body) || DEFAULT_TITLE[type];
  return { id: slug(a.id ?? '') || slug(title) || type, type, title, language: type === 'code' ? lang : null, explicit };
}

/** Info strings of artifacts whose content may hold fenced code: a markdown or slides block with an id. */
const NESTS = /^\s*(?:markdown|md|slides)\s[^\n]*\bid=/i;

/** `explicit` collects the artifacts whose fence has an id (the new format). */
function splitFenced(text: string, explicit: Set<Artifact>): Segment[] {
  const out: Segment[] = [];
  const re = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\n`]*)$/gm;
  let pos = 0;
  let open: { mark: string; info: string; at: number; body: number; nests: boolean; depth: number } | null = null;
  const push = ({ explicit: isNew, ...made }: Omit<Artifact, 'content' | 'incomplete'> & { explicit: boolean }, body: string, start: number, incomplete: boolean) => {
    const before = text.slice(pos, start);
    if (before.trim()) out.push({ kind: 'text', text: before });
    const artifact: Artifact = { ...made, content: body.replace(/\r?\n$/, ''), incomplete };
    if (isNew) explicit.add(artifact);
    out.push({ kind: 'artifact', artifact });
  };
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (!open) {
      open = { mark: m[1], info: m[2], at: m.index, body: m.index + m[0].length + 1, nests: NESTS.test(m[2]), depth: 0 };
      continue;
    }
    // Inside a document artifact, fenced code nests: an opening fence with a language goes one level in.
    if (open.nests && m[1][0] === open.mark[0] && m[2].trim()) { open.depth += 1; continue; }
    // A closing fence: the same character, at least as long, nothing after it.
    if (m[1][0] !== open.mark[0] || m[1].length < open.mark.length || m[2].trim()) continue;
    if (open.depth > 0) { open.depth -= 1; continue; }
    const body = text.slice(Math.min(open.body, m.index), m.index);
    const made = fenceArtifact(open.info, body, false);
    if (made) {
      push(made, body, open.at, false);
      pos = m.index + m[0].length;
    }
    open = null;
  }
  if (open) {
    const body = text.slice(Math.min(open.body, text.length));
    const made = fenceArtifact(open.info, body, true);
    if (made) {
      push(made, body, open.at, true);
      return out;
    }
  }
  const rest = text.slice(pos);
  if (rest.trim() || !out.length) out.push({ kind: 'text', text: rest });
  return out;
}

// --------------------------------------------- the older <artifact> tag

const OPEN = '<artifact';
const CLOSE = '</artifact>';

/** Fence ranges ([start, end)) so a tag inside ``` code is left alone. */
function fences(text: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const re = /^ {0,3}(```|~~~)/gm;
  let open = -1;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (open < 0) open = m.index;
    else { out.push([open, m.index]); open = -1; }
  }
  if (open >= 0) out.push([open, text.length]);
  return out;
}

function parseTagged(text: string): Segment[] {
  const segs: Segment[] = [];
  const fenced = fences(text);
  const inFence = (i: number) => fenced.some(([a, b]) => i > a && i < b);
  let pos = 0;
  let n = 0;
  for (;;) {
    let at = text.indexOf(OPEN, pos);
    while (at >= 0 && (inFence(at) || !/[\s>]/.test(text[at + OPEN.length] ?? ' '))) at = text.indexOf(OPEN, at + 1);
    if (at < 0) break;
    const before = text.slice(pos, at);
    if (before.trim()) segs.push({ kind: 'text', text: before });
    const headerEnd = text.indexOf('>', at);
    n += 1;
    if (headerEnd < 0) {
      segs.push({ kind: 'artifact', artifact: { id: `artifact-${n}`, type: 'code', title: '', language: null, content: '', incomplete: true } });
      return segs;
    }
    const a = attrs(text.slice(at + OPEN.length, headerEnd));
    const type = (ARTIFACT_TYPES as readonly string[]).includes(a.type) ? (a.type as ArtifactType) : 'code';
    const title = a.title || '';
    const closeAt = text.indexOf(CLOSE, headerEnd + 1);
    let body = closeAt >= 0 ? text.slice(headerEnd + 1, closeAt) : text.slice(headerEnd + 1);
    if (closeAt < 0) {
      for (let k = CLOSE.length - 1; k > 0; k--) if (body.endsWith(CLOSE.slice(0, k))) { body = body.slice(0, -k); break; }
    }
    segs.push({
      kind: 'artifact',
      artifact: {
        id: slug(a.id || title) || `artifact-${n}`,
        type,
        title: title || DEFAULT_TITLE[type],
        language: a.language || null,
        content: body.replace(/^\r?\n/, '').replace(/\r?\n$/, ''),
        incomplete: closeAt < 0,
      },
    });
    if (closeAt < 0) return segs;
    pos = closeAt + CLOSE.length;
  }
  const rest = text.slice(pos);
  if (rest.trim() || !segs.length) segs.push({ kind: 'text', text: rest });
  return segs;
}

// ------------------------------------------------------------- reading

/** The reply may hold artifacts: a fence with an id, an older visual fence, or an <artifact> tag. */
export const mayHaveArtifacts = (text: string): boolean =>
  text.includes('<artifact') || /^ {0,3}(?:`{3,}|~{3,})[ \t]*(?:(?:html|svg|mermaid)\b|[\w+#.-]+[ \t]+[^\n]*\bid=)/im.test(text);

/**
 * A reply as text and artifacts, in order. A fence with an id whose id came
 * earlier in the reply gets -2, -3…; the older shapes (no id, the tag) keep
 * the plain ids replies were saved with.
 */
export function parseArtifacts(text: string): Segment[] {
  const tagged = text.includes('<artifact') ? parseTagged(text) : [{ kind: 'text' as const, text }];
  const explicit = new Set<Artifact>();
  const segs = tagged.flatMap((s) => (s.kind === 'text' ? splitFenced(s.text, explicit) : [s]));
  const seen = new Map<string, number>();
  for (const s of segs) {
    if (s.kind !== 'artifact') continue;
    const n = (seen.get(s.artifact.id) ?? 0) + 1;
    seen.set(s.artifact.id, n);
    if (n > 1 && explicit.has(s.artifact)) s.artifact.id = `${s.artifact.id}-${n}`.slice(0, 64);
  }
  return segs.length ? segs : [{ kind: 'text', text }];
}

/** The artifacts of a reply, in order. */
export const artifactsOf = (text: string): Artifact[] =>
  parseArtifacts(text).flatMap((s) => (s.kind === 'artifact' ? [s.artifact] : []));

// ------------------------------------------------------------- the page

/** Every artifact in the thread, by id, oldest version first (writing an id again makes a new version). */
export function collectVersions(thread: readonly ChatMessage[]): Map<string, Array<{ messageId: string; artifact: Artifact }>> {
  const out = new Map<string, Array<{ messageId: string; artifact: Artifact }>>();
  for (const m of thread) {
    if (m.role !== 'assistant' || !mayHaveArtifacts(m.text)) continue;
    for (const artifact of artifactsOf(m.text)) out.set(artifact.id, [...(out.get(artifact.id) ?? []), { messageId: m.id, artifact }]);
  }
  return out;
}

/** Previewed in the sandbox runner; markdown, csv and slides are shown by the page itself; code has no preview. */
export const runsInSandbox = (t: ArtifactType): boolean => t === 'html' || t === 'svg' || t === 'mermaid' || t === 'react';
export const hasPreview = (t: ArtifactType): boolean => runsInSandbox(t) || t === 'markdown' || t === 'csv' || t === 'slides';

const EXT: Record<string, string> = {
  python: 'py', py: 'py', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', java: 'java', kotlin: 'kt',
  c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', cs: 'cs', go: 'go', rust: 'rs', ruby: 'rb', php: 'php', swift: 'swift', sql: 'sql',
  bash: 'sh', sh: 'sh', shell: 'sh', json: 'json', yaml: 'yml', yml: 'yml', css: 'css', xml: 'xml', dart: 'dart', r: 'r', lua: 'lua',
};

/** A file name and type for Download. */
export function downloadName(a: Pick<Artifact, 'type' | 'title' | 'language' | 'id'>): { name: string; mime: string } {
  const base = slug(a.title || a.id) || 'artifact';
  switch (a.type) {
    case 'html': return { name: `${base}.html`, mime: 'text/html' };
    case 'svg': return { name: `${base}.svg`, mime: 'image/svg+xml' };
    case 'mermaid': return { name: `${base}.mmd`, mime: 'text/plain' };
    case 'markdown': return { name: `${base}.md`, mime: 'text/markdown' };
    case 'slides': return { name: `${base}.md`, mime: 'text/markdown' };
    case 'csv': return { name: `${base}.csv`, mime: 'text/csv' };
    case 'react': return { name: `${base}.jsx`, mime: 'text/javascript' };
    default: return { name: `${base}.${EXT[(a.language ?? '').toLowerCase()] ?? 'txt'}`, mime: 'text/plain' };
  }
}

/** The highlighter language for Code view. */
export const codeLanguage = (a: Pick<Artifact, 'type' | 'language'>): string =>
  a.type === 'react' ? 'javascript' : a.type === 'html' || a.type === 'svg' ? 'xml' : a.type === 'markdown' || a.type === 'slides' ? 'markdown' : a.type === 'mermaid' || a.type === 'csv' ? '' : (a.language ?? '').toLowerCase();
