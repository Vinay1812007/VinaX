/**
 * The email to someone who has not opened VinaX for a month (schema 36), sent
 * by the `comeback-email` job (_lib/jobs.ts, hourly).
 *
 *   who    an account whose every device, and the account itself, has been
 *          quiet for 30 days; not blocked, and who has not said stop
 *   once   per time away: `accounts.comeback_at` is when it went out, and the
 *          same person gets another only after coming back and then being away
 *          for a month again
 *   when   10 AM to 8 PM India time, at most DAILY_MAX a day, the most
 *          recently quiet first: Resend's free plan sends 100 emails a day,
 *          and the sign-in codes must always have room
 *   what   their most played artist and up to three of that artist's songs
 *
 * Every one carries a "Stop these emails" link and the one-click header mail
 * apps use (_lib/emailOff.ts). The owner's switch: Notification Rules ›
 * Account emails (`email.comeback`).
 */
import { audit } from './audit';
import { db, dbConfigured, q, type DbEnv } from './db';
import { comebackEmail, emailAllowed, emailConfigured, sendBatch, sendEmail, SITE, type Email, type EmailEnv, type SendResult } from './email';
import { emailOffToken, type EmailOffEnv } from './emailOff';
import { byArtist, localParts, songLink } from './outreach';
import { searchCatalogSongs } from './trends/catalog';
import type { CatalogCandidate } from './trends/matcher';

export const QUIET_DAYS = 30;
export const DAILY_MAX = 40;
const FROM_HOUR = 10;
const TO_HOUR = 20;

type Env = DbEnv & EmailEnv & EmailOffEnv;
export interface ComebackPerson { id: string; name: string | null; email: string; lastActive: string; topArtist: string | null }
type Search = (query: string, limit: number) => Promise<CatalogCandidate[]>;

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function asPeople(v: unknown): { sentToday: number; waiting: number; rows: ComebackPerson[] } {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const rows = (Array.isArray(o.rows) ? (o.rows as Record<string, unknown>[]) : [])
    .map((r) => ({ id: str(r.id) ?? '', name: str(r.name), email: str(r.email) ?? '', lastActive: str(r.lastActive) ?? '', topArtist: str(r.topArtist) }))
    .filter((r) => r.id && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(r.email));
  return { sentToday: Number(o.sentToday) || 0, waiting: Number(o.waiting) || 0, rows };
}

/** Up to three songs by the artist; none when the catalogue does not answer. */
function songsFinder(search: Search): (artist: string | null) => Promise<CatalogCandidate[]> {
  const had = new Map<string, Promise<CatalogCandidate[]>>();
  let failed = 0;
  return (artist) => {
    if (!artist || failed >= 3) return Promise.resolve([]);
    let p = had.get(artist);
    if (!p) {
      p = search(artist, 12).then((l) => l.filter((s) => byArtist(s, artist)).slice(0, 3)).catch(() => { failed += 1; return []; });
      had.set(artist, p);
    }
    return p;
  };
}

async function emailFor(env: Env, p: ComebackPerson, songs: CatalogCandidate[]): Promise<Email | null> {
  const token = await emailOffToken(env, p.id);
  if (!token) return null;
  return comebackEmail(p.email, p.name, {
    artist: p.topArtist,
    songs: songs.map((s) => ({ title: s.title, href: `${SITE}${songLink(s.id)}` })),
    stopUrl: `${SITE}/api/email/off?t=${token}`,
  });
}

/** The job. Never sends twice for one time away: the row is marked before the emails leave, and unmarked if they did not. */
export async function runComeback(env: Env, now = Date.now(), search: Search = searchCatalogSongs): Promise<Record<string, unknown>> {
  if (!dbConfigured(env)) return { off: 'no database' };
  if (!emailConfigured(env)) return { off: 'no email key' };
  if (!(await emailAllowed(env, 'comeback'))) return { off: 'switched off' };
  const { hour } = localParts(now, null);
  if (hour < FROM_HOUR || hour >= TO_HOUR) return { waiting: 'daytime in India' };
  const r = await db.rpc<unknown>(env, 'comeback_people', { p_quiet_days: QUIET_DAYS, p_limit: DAILY_MAX }, { timeoutMs: 30_000 });
  if (!r.ok) throw new Error(`comeback_people unreadable (${r.error}${r.code ? ` ${r.code}` : ''})`);
  const { sentToday, waiting, rows } = asPeople(r.value);
  const due = rows.slice(0, Math.max(0, DAILY_MAX - sentToday));
  if (!due.length) return { sent: 0, waiting, sentToday };

  const songsOf = songsFinder(search);
  const ready: Array<{ id: string; email: Email }> = [];
  for (const p of due) {
    const email = await emailFor(env, p, await songsOf(p.topArtist));
    if (!email) return { off: 'no secret to sign the stop link with' };
    ready.push({ id: p.id, email });
  }
  const ids = ready.map((x) => x.id);
  const at = new Date(now).toISOString();
  const claim = await db.update(env, 'accounts', q().in('id', ids), { comeback_at: at });
  if (!claim.ok) throw new Error(`not marked, so not sent (${claim.error})`);
  const sent = await sendBatch(env, ready.map((x) => x.email), `comeback/${at.slice(0, 13)}/${ids[0]}/${ids.length}`);
  if (!sent.ok) {
    // No answer at all: they may have gone out, and twice is worse than never.
    if (sent.status === null) throw new Error(`no answer from Resend (${sent.error}); not tried again`);
    await db.update(env, 'accounts', q().in('id', ids), { comeback_at: null });
    throw new Error(`Resend refused them (${sent.error}); they go out in a later run`);
  }
  await audit({ env, actor: 'auto' }, { action: 'comeback-email', summary: `"we miss you" email sent to ${ids.length} ${ids.length === 1 ? 'person' : 'people'} away for a month`, after: { people: ids.length } });
  return { sent: ids.length, waiting: Math.max(0, waiting - ids.length), sentToday: sentToday + ids.length };
}

/** The console's test: the email as it is, to the admins asking, marked [Test]. Its stop link works on no account. */
export async function sendComebackTest(env: Env, to: string[], search: Search = searchCatalogSongs): Promise<SendResult> {
  const artist = 'A.R. Rahman';
  const email = await emailFor(env, { id: 'test', name: null, email: to[0] ?? '', lastActive: '', topArtist: artist }, await songsFinder(search)(artist));
  if (!email) return { ok: false, error: 'not_configured', status: null };
  return sendEmail(env, { ...email, to, subject: `[Test] ${email.subject}` });
}

export interface ComebackSummary { waiting: number; sent: number; cameBack: number; stopped: number }
/** What the console shows: who is waiting, and in the last 90 days how many were sent and how many came back. */
export async function comebackSummary(env: DbEnv): Promise<ComebackSummary | null> {
  const r = await db.rpc<Record<string, unknown>>(env, 'comeback_summary', { p_quiet_days: QUIET_DAYS }, { timeoutMs: 20_000 });
  if (!r.ok || !r.value) return null;
  const n = (k: string): number => Number(r.value?.[k]) || 0;
  return { waiting: n('waiting'), sent: n('sent'), cameBack: n('cameBack'), stopped: n('stopped') };
}
