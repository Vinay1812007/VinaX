/**
 * VinaX AI artifacts — reading the document kinds the page shows itself
 * (README.md (VinaX AI) "Artifacts"): slides split into slides, a csv table
 * into rows, and which office file each kind can also be downloaded as.
 * The sandbox page (sandbox/index.html, docs:start…docs:end) reads them the
 * same way; artifactsDocs.test.ts holds both to the same examples.
 */
import type { Artifact, ArtifactType } from '../../engine/artifacts';
import { downloadName } from '../../engine/artifacts';

/** A deck's slides: sections split on lines holding only `---` (not inside fenced code). Empty slides are dropped. */
export function splitSlides(src: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  let fence: string | null = null;
  for (const line of src.replace(/\r\n?/g, '\n').split('\n')) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
    }
    if (!fence && /^[ \t]*---[ \t]*$/.test(line)) {
      out.push(cur.join('\n'));
      cur = [];
      continue;
    }
    cur.push(line);
  }
  out.push(cur.join('\n'));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Rows of a csv table: quoted fields may hold commas, quotes ("") and line breaks. A file with tabs and no commas splits on tabs. */
export function parseCsv(src: string): string[][] {
  const text = src.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const first = text.slice(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n'));
  const sep = !first.includes(',') && first.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

export type OfficeFormat = 'docx' | 'xlsx' | 'pptx';

const OFFICE: Partial<Record<ArtifactType, { format: OfficeFormat; label: string; mime: string }>> = {
  markdown: { format: 'docx', label: 'Download as a document (.docx)', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  csv: { format: 'xlsx', label: 'Download as a spreadsheet (.xlsx)', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  slides: { format: 'pptx', label: 'Download as slides (.pptx)', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
};

/** The office file a kind can also be downloaded as (built in the sandbox), or null. */
export const officeFile = (type: ArtifactType): { format: OfficeFormat; label: string; mime: string } | null => OFFICE[type] ?? null;

/** The office file's name: the artifact's own name with the office extension. */
export const officeName = (a: Pick<Artifact, 'type' | 'title' | 'language' | 'id'>, format: OfficeFormat): string =>
  downloadName(a).name.replace(/\.[a-z0-9]+$/i, '') + '.' + format;

/** Code the sandbox can run: Python and JavaScript. */
export function runnable(a: Pick<Artifact, 'type' | 'language'>): 'python' | 'javascript' | null {
  if (a.type !== 'code') return null;
  const l = (a.language ?? '').toLowerCase();
  if (l === 'python' || l === 'py' || l === 'python3') return 'python';
  if (l === 'javascript' || l === 'js' || l === 'mjs') return 'javascript';
  return null;
}

/** Save bytes or text as a file on this device. */
export function saveFile(data: BlobPart, name: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
