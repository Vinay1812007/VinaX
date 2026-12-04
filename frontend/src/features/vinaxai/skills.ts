/**
 * VinaX AI — skills on the page (README.md (VinaX AI) "Skills"). The page
 * picks at most one skill for a message and sends its id; the Worker adds
 * that skill's instructions to the system prompt and lists it with the
 * reply ("Used the Document writer skill").
 *
 * Which skill:
 *   1. the one picked in the + menu for the next message (`pinSkill`);
 *   2. a message that starts with /<skill> (`/docs a leave policy for…`):
 *      the command is taken off the message;
 *   3. otherwise the switched-on skill whose trigger words the message
 *      uses the most (`matchSkill`); the listener's own skills first.
 * Built-in skills switched off (prefs.skillsOff) and the listener's own
 * skills switched off are never picked.
 */
import type { Skill, SkillsList } from './api';

/** A skill the page can pick: built in or the listener's own, with its slash name. */
export interface PickableSkill {
  id: string;
  name: string;
  description: string;
  triggers: string[];
  custom: boolean;
  /** `/docs`, `/haiku-poet`. */
  slash: string;
}

export const slashName = (name: string): string =>
  name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'skill';

/** Every skill that is on: the listener's own first, then the built-in ones. */
export function pickableSkills(list: SkillsList | undefined, off: readonly string[]): PickableSkill[] {
  // Any answer that is not a skills list (an old server, a proxy's error page) is no skills.
  const items = Array.isArray(list?.items) ? list.items : [];
  const builtins = Array.isArray(list?.builtin) ? list.builtin : [];
  const own = items.filter((s) => s && s.enabled && typeof s.name === 'string').map((s): PickableSkill => ({
    id: s.id, name: s.name, description: s.description, custom: true,
    triggers: Array.isArray(s.triggers) && s.triggers.length ? s.triggers : [s.name.toLowerCase()],
    slash: slashName(s.name),
  }));
  const taken = new Set(own.map((s) => s.slash));
  const builtin = builtins.filter((b) => b && typeof b.id === 'string' && !off.includes(b.id)).map((b): PickableSkill => ({
    id: b.id, name: b.name, description: b.description, triggers: Array.isArray(b.triggers) ? b.triggers : [], custom: false,
    // A listener's skill with the same slash name wins; the built-in one keeps its id as its name.
    slash: taken.has(b.id) ? `${b.id}-builtin` : b.id,
  }));
  return [...own, ...builtin];
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** How well a message matches a skill: longer trigger phrases count more. 0 = no match. */
export function skillScore(text: string, skill: Pick<PickableSkill, 'triggers'>): number {
  const t = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  let score = 0;
  for (const trigger of skill.triggers) {
    const phrase = trigger.trim().toLowerCase();
    if (phrase.length < 2) continue;
    // Whole words: a letter or digit may not touch either end.
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escape(phrase)}([^\\p{L}\\p{N}]|$)`, 'u');
    if (re.test(t)) score += 1 + (phrase.split(' ').length - 1) * 0.5;
  }
  return score;
}

/** The best skill for a message, or null. Short messages ("hi", "thanks") never pick one. */
export function matchSkill(text: string, skills: readonly PickableSkill[]): PickableSkill | null {
  if (text.trim().length < 12) return null;
  let best: PickableSkill | null = null;
  let top = 0;
  for (const s of skills) {
    const score = skillScore(text, s);
    if (score > top) { top = score; best = s; }
  }
  return best;
}

/** `/docs write a leave policy` → the docs skill and "write a leave policy". */
export function slashSkill(text: string, skills: readonly PickableSkill[]): { skill: PickableSkill; text: string } | null {
  const m = /^\s*\/([a-z0-9][a-z0-9-]{0,48})(?:\s+|$)([\s\S]*)$/i.exec(text);
  if (!m) return null;
  const skill = skills.find((s) => s.slash === m[1].toLowerCase());
  return skill ? { skill, text: m[2] } : null;
}

/** The skill for a message about to be sent: a pinned one, a /command, or the best match. */
export function chooseSkill(text: string, skills: readonly PickableSkill[], pinned: string | null): { skill: PickableSkill | null; text: string } {
  if (pinned) {
    const s = skills.find((x) => x.id === pinned);
    if (s) return { skill: s, text };
  }
  const slash = slashSkill(text, skills);
  if (slash) return { skill: slash.skill, text: slash.text.trim() ? slash.text : text };
  return { skill: matchSkill(text, skills), text };
}

/** The skill picked in the + menu for the next message (cleared once it is sent). */
let pinned: string | null = null;
const listeners = new Set<() => void>();
export const pinSkill = (id: string | null): void => { pinned = id; listeners.forEach((l) => l()); };
export const pinnedSkill = (): string | null => pinned;
export const onPinChange = (fn: () => void): (() => void) => { listeners.add(fn); return () => listeners.delete(fn); };

/** A SKILL.md file: YAML-style front matter (name, description, triggers) and the instructions. */
export interface SkillDraft { name: string; description: string; triggers: string; instructions: string }

const unquote = (v: string): string => v.trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();

export function parseSkillMd(raw: string): SkillDraft {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const fm = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  let name = '';
  let description = '';
  let triggers = '';
  let body = text;
  if (fm) {
    body = fm[2];
    const lines = fm[1].split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const kv = /^([A-Za-z_-]+)\s*:\s*(.*)$/.exec(lines[i]);
      if (!kv) continue;
      const key = kv[1].toLowerCase();
      let value = unquote(kv[2]);
      // A YAML block (`description: >` or `|`), or a value carried on indented lines.
      if (/^[>|][+-]?$/.test(kv[2].trim()) || kv[2].trim() === '') {
        const more: string[] = [];
        while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || (lines[i + 1].trim() === '' && /^\s+\S/.test(lines[i + 2] ?? '')))) more.push(lines[++i].trim());
        value = more.length && more.every((m) => m.startsWith('- '))
          ? more.map((m) => unquote(m.slice(2))).join(', ')
          : kv[2].trim().startsWith('|') ? more.join('\n').trim() : more.join(' ').replace(/\s+/g, ' ').trim();
      }
      if (key === 'name') name = value;
      else if (key === 'description') description = value;
      else if (key === 'triggers' || key === 'keywords') triggers = value.replace(/^\[|\]$/g, '').split(',').map(unquote).filter(Boolean).join(', ');
    }
  }
  body = body.trim();
  if (!name) {
    const h = /^#\s+(.+)$/m.exec(body);
    if (h) name = h[1].trim();
  }
  if (!description) {
    const para = body.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
    if (para) description = para.replace(/[*_`]/g, '').slice(0, 300);
  }
  // A skill made by another tool may name itself in kebab case.
  if (/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(name)) name = name.split('-').map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ');
  return { name: name.slice(0, 64), description: description.slice(0, 300), triggers, instructions: body.slice(0, 20_000) };
}

/** A skill as a SKILL.md file, for Download. */
export function skillMd(s: Pick<Skill, 'name' | 'description' | 'triggers' | 'instructions'>): string {
  return `---\nname: ${s.name}\ndescription: ${s.description}\n${s.triggers.length ? `triggers: ${s.triggers.join(', ')}\n` : ''}---\n\n${s.instructions}\n`;
}
