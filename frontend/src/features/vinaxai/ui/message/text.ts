/**
 * VinaX AI replies — the pure pieces of the renderer: how a streaming reply is cut into blocks, what Copy puts on the
 * clipboard, and the short lines for steps (search, files, tools) and the
 * model label. No React here, so all of it is unit-tested.
 */
import { tr } from '@/i18n';
import { codeLanguage, mayHaveArtifacts, parseArtifacts } from '../../engine/artifacts';
import type { ChatMessage, ReplyProgress, SearchStatus, SourcesInfo, ToolCall } from '../../engine/types';

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * A streaming reply cut into blocks at blank lines, so each finished block
 * is parsed once and only the last one is parsed again as words arrive.
 * Never cut inside a fenced block or $$ maths, and never before an indented
 * line (it belongs to the list item above it).
 */
export function streamBlocks(text: string): string[] {
  const lines = text.split('\n');
  const out: string[] = [];
  let cur: string[] = [];
  let fence: string | null = null;
  let math = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = FENCE.exec(line);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
    } else if (!fence && /^\s*\$\$/.test(line)) {
      const count = (line.match(/\$\$/g) ?? []).length;
      if (count % 2 === 1) math = !math;
    }
    cur.push(line);
    const next = lines[i + 1];
    if (!fence && !math && line.trim() === '' && next !== undefined && next.trim() !== '' && !/^[ \t]/.test(next) && cur.some((l) => l.trim())) {
      out.push(cur.join('\n'));
      cur = [];
    }
  }
  if (cur.length) out.push(cur.join('\n'));
  return out;
}

/** What Copy puts on the clipboard: the reply as written, each artifact as a plain titled code block (no id or title attributes). */
export function copyableText(text: string): string {
  if (!mayHaveArtifacts(text)) return text.trim();
  return parseArtifacts(text)
    .map((seg) => (seg.kind === 'text'
      ? seg.text
      : `\n**${seg.artifact.title}**\n\n\`\`\`${codeLanguage(seg.artifact)}\n${seg.artifact.content.replace(/\n$/, '')}\n\`\`\`\n`))
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** "GPT-OSS 120B · Groq" for the reply's footer. */
export function modelLabel(model: ChatMessage['model']): string | null {
  if (!model?.name) return null;
  return model.provider ? `${model.name} · ${model.provider}` : model.name;
}

/** Whole seconds of thinking (at least 1), or null when not timed. */
export const thoughtSeconds = (ms: number | null): number | null => (ms == null ? null : Math.max(1, Math.round(ms / 1000)));

const short = (q: string, max = 60): string => (q.length > max ? `${q.slice(0, max - 1)}…` : q);

/** The live line while the Worker searches the web. */
export function statusText(s: SearchStatus): string {
  if (s.step === 'searching') return tr('Searching the web for “{q}”', { q: short(s.query, 80) });
  if (s.step === 'planning') return tr('Planning the research');
  if (s.step === 'researching') return tr('Researching: {done} of {n} searches done', { done: s.done, n: s.queries.length });
  if (s.step === 'research_limit') return tr('Today’s research is used up, so this reply searches once');
  if (s.step === 'note') return s.message;
  if (!s.count) return tr('No useful results; answering without them');
  return tr('Found {n} results', { n: s.count });
}

/** True while the status line describes work still going on. */
export const statusLive = (s: SearchStatus): boolean => s.step === 'searching' || s.step === 'planning' || s.step === 'researching';

/** "Reading report.pdf and 2 more files" while a reply reads its files. */
export function progressText(p: ReplyProgress): string {
  const [first] = p.names;
  if (!first) return tr('Reading {n} files', { n: p.count });
  const rest = p.count - 1;
  return rest > 0 ? tr('Reading {name} and {n} more', { name: first, n: rest }) : tr('Reading {name}', { name: first });
}

/** The finished search step under the thinking fold: "Searched the web · 5 sources". */
export function searchedText(s: SourcesInfo): string {
  return s.via === 'research'
    ? tr('Researched {q} searches · {n} sources', { q: s.queries?.length ?? 1, n: s.items.length })
    : tr('Searched the web · {n} sources', { n: s.items.length });
}

/** One tool call as a short line: "Used Library · search_songs". */
export function toolLine(call: ToolCall): string {
  if (call.connector === 'skills') return call.status === 'calling' ? tr('Using the {name} skill', { name: call.connectorName }) : tr('Used the {name} skill', { name: call.connectorName });
  return call.status === 'calling'
    ? tr('Using {name}', { name: `${call.connectorName} · ${call.name}` })
    : tr('Used {name}', { name: `${call.connectorName} · ${call.name}` });
}

/** "820 ms" / "1.4 s". */
export const durationText = (ms: number): string => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

/** "14:05", or the date as well when it was not today. */
export function timeLabel(iso: string, now = new Date()): string | null {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return null;
  try {
    return d.toDateString() === now.toDateString()
      ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return null;
  }
}
