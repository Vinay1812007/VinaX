/**
 * VinaX AI — the person's settings that follow the account (schema 33,
 * ai_settings): their preferences (free text), the reply style they picked
 * and their own styles. GET/PUT /api/ai/settings reads and writes them; the
 * chat route, Live voice (live-token.ts) and scheduled tasks (tasks.ts) fill
 * the reply's Personal from them when the page does not send those fields
 * itself (an older page keeps sending its own).
 */
import { db, q, type DbEnv, type Rows } from '../db';
import { cleanField, REPLY_STYLES, type Personal, type ReplyStyle } from './instructions';

export const SETTINGS_LIMITS = Object.freeze({ preferences: 4_000, styles: 20, styleName: 40, styleText: 1_500 });

export interface CustomStyle { id: string; name: string; text: string }

export interface UserSettings {
  preferences: string;
  /** A built-in style id ('normal' = none picked) or the id of one of `customStyles`. */
  style: string;
  customStyles: CustomStyle[];
}

export const EMPTY_SETTINGS: UserSettings = Object.freeze({ preferences: '', style: 'normal', customStyles: [] as CustomStyle[] }) as UserSettings;

interface SettingsRow { account_id: string; preferences: string | null; style: string | null; custom_styles: unknown; updated_at: string }

const STYLE_ID = /^[A-Za-z0-9_-]{1,40}$/;

/** One stored or sent custom style, cleaned; null when it has no name or no text. */
function cleanStyle(raw: unknown): CustomStyle | null {
  const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!v) return null;
  const name = cleanField(v.name, SETTINGS_LIMITS.styleName)?.replace(/[<>{}]/g, '').trim();
  const text = cleanField(v.text, SETTINGS_LIMITS.styleText);
  if (!name || !text) return null;
  const id = typeof v.id === 'string' && STYLE_ID.test(v.id) && !REPLY_STYLES.includes(v.id as ReplyStyle) ? v.id : `cs_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  return { id, name, text };
}

/** A row as the page sees it; anything malformed reads as not set. */
export function settingsOf(row: Pick<SettingsRow, 'preferences' | 'style' | 'custom_styles'> | null | undefined): UserSettings {
  if (!row) return { ...EMPTY_SETTINGS, customStyles: [] };
  const customStyles: CustomStyle[] = [];
  for (const raw of Array.isArray(row.custom_styles) ? row.custom_styles.slice(0, SETTINGS_LIMITS.styles) : []) {
    const s = cleanStyle(raw);
    if (s && !customStyles.some((c) => c.id === s.id)) customStyles.push(s);
  }
  const style = typeof row.style === 'string' && (REPLY_STYLES.includes(row.style as ReplyStyle) || customStyles.some((c) => c.id === row.style)) ? row.style : 'normal';
  return { preferences: typeof row.preferences === 'string' ? row.preferences.slice(0, SETTINGS_LIMITS.preferences) : '', style, customStyles };
}

export async function readUserSettings(env: DbEnv, accountId: string): Promise<{ ok: true; value: UserSettings } | { ok: false }> {
  const r = await db.one<SettingsRow>(env, 'ai_settings', q().eq('account_id', accountId).select('preferences,style,custom_styles'));
  return r.ok ? { ok: true, value: settingsOf(r.value) } : { ok: false };
}

export function writeUserSettings(env: DbEnv, accountId: string, s: UserSettings): Promise<Rows<unknown>> {
  return db.upsert(env, 'ai_settings', {
    account_id: accountId,
    preferences: s.preferences || null,
    style: s.style === 'normal' ? null : s.style,
    custom_styles: s.customStyles,
    updated_at: new Date().toISOString(),
  }, 'account_id');
}

/**
 * A PUT body applied to the current settings: each field sent replaces the
 * stored one. An error code when something is the wrong shape or too long.
 * A picked custom style that the new list no longer has falls back to none.
 */
export function applySettingsPatch(now: UserSettings, body: Record<string, unknown>): { ok: true; value: UserSettings } | { ok: false; error: string } {
  const next: UserSettings = { ...now, customStyles: [...now.customStyles] };
  if ('preferences' in body) {
    if (body.preferences !== null && typeof body.preferences !== 'string') return { ok: false, error: 'bad_request' };
    if (typeof body.preferences === 'string' && body.preferences.length > SETTINGS_LIMITS.preferences) return { ok: false, error: 'too_long' };
    next.preferences = cleanField(body.preferences, SETTINGS_LIMITS.preferences) ?? '';
  }
  if ('customStyles' in body) {
    const list = body.customStyles;
    if (!Array.isArray(list)) return { ok: false, error: 'bad_request' };
    if (list.length > SETTINGS_LIMITS.styles) return { ok: false, error: 'too_many' };
    const out: CustomStyle[] = [];
    for (const raw of list) {
      const v = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      if ((typeof v.name === 'string' && v.name.trim().length > SETTINGS_LIMITS.styleName) || (typeof v.text === 'string' && v.text.length > SETTINGS_LIMITS.styleText)) return { ok: false, error: 'too_long' };
      const s = cleanStyle(raw);
      if (!s) return { ok: false, error: 'bad_style' };
      if (out.some((c) => c.id === s.id)) s.id = `cs_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      out.push(s);
    }
    next.customStyles = out;
    if (!REPLY_STYLES.includes(next.style as ReplyStyle) && !out.some((c) => c.id === next.style)) next.style = 'normal';
  }
  if ('style' in body) {
    const style = body.style == null || body.style === '' ? 'normal' : body.style;
    if (typeof style !== 'string' || !(REPLY_STYLES.includes(style as ReplyStyle) || next.customStyles.some((c) => c.id === style))) return { ok: false, error: 'bad_style' };
    next.style = style;
  }
  return { ok: true, value: next };
}

/**
 * The most a reply's Personal carries once merged: saved preferences may be
 * longer than what a page sends (SETTINGS_LIMITS.preferences), so the merge
 * caps them again.
 */
export const MERGED_LIMITS = Object.freeze({ instructions: 4_000, about: 1_500 });

/**
 * The reply's Personal: what the page sent wins field by field (an older
 * page sends its own instructions and style); the account's saved
 * preferences and style fill what it left out. A style the page marks as
 * picked for this chat (`styleSet`) wins even when it is 'normal'. Null when
 * nothing is set.
 */
export function mergePersonal(sent: Personal | null, saved: UserSettings | null): Personal | null {
  const { styleSet, ...rest } = sent ?? {};
  const out: Personal = rest;
  if (saved) {
    if (!out.instructions && saved.preferences.trim()) out.instructions = saved.preferences.trim();
    const sentStyle = styleSet === true || !!out.customStyle || (!!out.style && out.style !== 'normal');
    if (!sentStyle) {
      const custom = saved.customStyles.find((c) => c.id === saved.style);
      if (custom) out.customStyle = { name: custom.name, text: custom.text };
      else if (REPLY_STYLES.includes(saved.style as ReplyStyle) && saved.style !== 'normal') out.style = saved.style as ReplyStyle;
    }
  }
  if (out.instructions) out.instructions = out.instructions.slice(0, MERGED_LIMITS.instructions);
  if (out.about) out.about = out.about.slice(0, MERGED_LIMITS.about);
  const any = out.name || out.about || out.instructions || (out.style && out.style !== 'normal') || out.customStyle || out.language;
  return any ? out : null;
}
