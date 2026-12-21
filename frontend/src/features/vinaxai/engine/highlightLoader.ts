/**
 * VinaX AI — the one way code gets its colours: loads the highlighter
 * (engine/highlight.ts, its own chunk) the first time code needs it, for
 * code blocks in replies and the artifact code view alike. A failed load
 * leaves the code plain, and the next caller tries again.
 */
export type Highlighter = (code: string, lang: string) => string | null;

let ready: Highlighter | null = null;
let loading: Promise<Highlighter | null> | null = null;

/** The highlighter once loaded (null until then): for a first paint without waiting. */
export const highlighterNow = (): Highlighter | null => ready;

export function loadHighlighter(): Promise<Highlighter | null> {
  loading ??= import('./highlight')
    .then((m) => (ready = m.highlight))
    .catch(() => {
      loading = null;
      return null;
    });
  return loading;
}

/** Names people write in a fence (or an artifact's language), as the highlighter knows them. */
const ALIAS: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', sh: 'bash', zsh: 'bash',
  shell: 'bash', console: 'bash', html: 'xml', svg: 'xml', yml: 'yaml', md: 'markdown', 'c++': 'cpp', 'c#': 'csharp', cs: 'csharp',
  kt: 'kotlin', rb: 'ruby', rs: 'rust', golang: 'go', ps1: 'powershell', tex: 'latex', docker: 'dockerfile',
};
export const highlightLang = (lang: string): string => ALIAS[lang.toLowerCase()] ?? lang.toLowerCase();
