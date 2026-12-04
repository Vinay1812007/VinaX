/**
 * VinaX AI — Settings → Skills → Add from GitHub.
 *
 *   POST /api/ai/skills/import { source }
 *        → 200 { text, url }   the SKILL.md file, for the page to read and show
 *                              in the skill form (nothing is saved here)
 *        → 400 bad_source · 404 skill_not_found · 413 too_large · 502 unreachable
 *        → 401 signed_out · 429 rate_limited
 *
 * `source` may be:
 *   - a GitHub link to a SKILL.md file (github.com/<owner>/<repo>/blob/<ref>/…/SKILL.md)
 *   - a GitHub link to the skill's folder (…/tree/<ref>/…/<skill>)
 *   - a raw.githubusercontent.com link (a file, or a folder that holds SKILL.md)
 *   - an install command as skill catalogues show it:
 *     `npx skills add NVIDIA/skills --skill rag-blueprint`, or `NVIDIA/skills rag-blueprint`
 *     (the skill is looked for at skills/<name>/SKILL.md, <name>/SKILL.md, then
 *     anywhere in the repository through GitHub's tree listing).
 * Only GitHub is fetched from; nothing else, never this site.
 */
import { CORS, json } from '../../../_lib/authShared';
import { readJsonCapped } from '../../../_lib/body';
import type { AiEnv } from '../../../_lib/ai/types';
import { skillGate } from '../skills';

interface Ctx { request: Request; env: AiEnv }

const MAX_BYTES = 64_000;
/** GitHub's tree listing of a large skills repository (NVIDIA/skills is several hundred KB). */
const TREE_MAX_BYTES = 4_000_000;
const SEG = /^[A-Za-z0-9._-]{1,100}$/;
const NAME = /^[a-z0-9][a-z0-9._-]{0,80}$/i;

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'POST, OPTIONS' } });

/** Where to look: raw file addresses to try in order, or a repo and a skill name to find. */
export type ImportPlan = { files: string[] } | { repo: string; ref: string; name: string };

const raw = (owner: string, repo: string, ref: string, path: string): string => `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path.replace(/^\/+|\/+$/g, '')}`;
const withSkillMd = (path: string): string[] => (/\.(md|markdown)$/i.test(path) ? [path] : [`${path.replace(/\/+$/, '')}/SKILL.md`]);

/** Read what the listener pasted. Null when it is not a GitHub skill we can fetch. Exported for tests. */
export function importPlan(input: string): ImportPlan | null {
  const s = input.trim();
  if (!s || s.length > 500) return null;
  // An install command: `npx skills add owner/repo --skill name` (or -s), or `owner/repo name`.
  const cmd = /^(?:npx\s+(?:-y\s+)?skills(?:@[\w.-]+)?\s+add\s+)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:@([A-Za-z0-9._/-]+))?\s+(?:(?:--skill|-s)\s+)?([a-z0-9][a-z0-9._-]*)\s*$/i.exec(s);
  if (cmd && !/^https?:/i.test(s)) {
    const [, owner, repo, ref, name] = cmd;
    if (!SEG.test(owner) || !SEG.test(repo) || !NAME.test(name)) return null;
    return { repo: `${owner}/${repo}`, ref: ref || 'HEAD', name };
  }
  let url: URL;
  try { url = new URL(s); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const parts = url.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  if (parts.some((p) => p === '..' || p === '.')) return null;
  if (url.hostname === 'raw.githubusercontent.com') {
    if (parts.length < 4 || !parts.slice(0, 2).every((p) => SEG.test(p))) return null;
    const [owner, repo, ref, ...rest] = parts;
    return { files: withSkillMd(rest.join('/')).map((p) => raw(owner, repo, ref, p)) };
  }
  if (url.hostname === 'github.com' || url.hostname === 'www.github.com') {
    const [owner, repo, kind, ref, ...rest] = parts;
    if (!owner || !repo || !SEG.test(owner) || !SEG.test(repo)) return null;
    if ((kind === 'blob' || kind === 'tree') && ref && rest.length) return { files: withSkillMd(rest.join('/')).map((p) => raw(owner, repo, ref, p)) };
    return null;
  }
  return null;
}

async function getText(url: string, fetcher: typeof fetch, max = MAX_BYTES): Promise<{ ok: true; text: string } | { ok: false; status: number | 'big' | 'net' }> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 10_000);
  try {
    const r = await fetcher(url, { signal: ac.signal, redirect: 'follow', headers: { accept: 'text/plain, text/markdown, */*;q=0.5', 'user-agent': 'VinaX-AI-skills (+https://www.vinaxmusic.online)' } });
    if (!r.ok) return { ok: false, status: r.status };
    const len = Number(r.headers.get('content-length') ?? 0);
    if (len > max) return { ok: false, status: 'big' };
    const text = await r.text();
    if (text.length > max) return { ok: false, status: 'big' };
    return { ok: true, text };
  } catch {
    return { ok: false, status: 'net' };
  } finally {
    clearTimeout(t);
  }
}

/** Fetch the plan's SKILL.md: the first address that answers. */
export async function fetchSkill(plan: ImportPlan, fetcher: typeof fetch = fetch): Promise<{ ok: true; text: string; url: string } | { ok: false; error: 'skill_not_found' | 'too_large' | 'unreachable' }> {
  let files: string[];
  if ('files' in plan) files = plan.files;
  else {
    const [owner, repo] = plan.repo.split('/');
    files = [raw(owner, repo, plan.ref, `skills/${plan.name}/SKILL.md`), raw(owner, repo, plan.ref, `${plan.name}/SKILL.md`)];
  }
  let unreachable = false;
  for (const f of files) {
    const r = await getText(f, fetcher);
    if (r.ok) return { ok: true, text: r.text, url: f };
    if (r.status === 'big') return { ok: false, error: 'too_large' };
    if (r.status === 'net' || (typeof r.status === 'number' && r.status >= 500)) unreachable = true;
  }
  if ('repo' in plan) {
    // Anywhere else in the repository (plugins/<p>/skills/<name>/SKILL.md…): one look at GitHub's tree.
    const tree = await getText(`https://api.github.com/repos/${plan.repo}/git/trees/${encodeURIComponent(plan.ref)}?recursive=1`, fetcher, TREE_MAX_BYTES);
    if (tree.ok) {
      try {
        const paths = ((JSON.parse(tree.text) as { tree?: Array<{ path?: string }> }).tree ?? []).map((x) => x.path ?? '');
        const hit = paths.find((p) => p.endsWith(`/${plan.name}/SKILL.md`) || p === `${plan.name}/SKILL.md`);
        if (hit) {
          const [owner, repo] = plan.repo.split('/');
          const url = raw(owner, repo, plan.ref, hit);
          const r = await getText(url, fetcher);
          if (r.ok) return { ok: true, text: r.text, url };
          if (r.status === 'big') return { ok: false, error: 'too_large' };
        }
      } catch { /* not a tree: not found */ }
    } else if (tree.status === 'big') {
      // A very large repository: its listing is past the cap, so only the usual places were tried.
    } else if (tree.status === 'net' || (typeof tree.status === 'number' && tree.status >= 500)) unreachable = true;
  }
  return { ok: false, error: unreachable ? 'unreachable' : 'skill_not_found' };
}

export const onRequestPost = async (ctx: Ctx): Promise<Response> => {
  const g = await skillGate(ctx, true);
  if (g instanceof Response) return g;
  const read = await readJsonCapped<{ source?: unknown } | null>(ctx.request, 4_000);
  if (!read.ok || !read.value || typeof read.value.source !== 'string') return json({ error: 'bad_request' }, 400);
  const plan = importPlan(read.value.source);
  if (!plan) return json({ error: 'bad_source' }, 400);
  const r = await fetchSkill(plan);
  if (!r.ok) return json({ error: r.error }, r.error === 'skill_not_found' ? 404 : r.error === 'too_large' ? 413 : 502);
  return json({ text: r.text, url: r.url });
};
