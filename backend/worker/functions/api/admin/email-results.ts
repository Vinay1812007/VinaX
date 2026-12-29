/**
 * GET /api/admin/email-results → what became of the newest emails (at most 500), asked from the email service now.
 *   { configured: true, state: 'ok', from, to, more, totals: { sent, delivered, opened, bounced, spam, waiting, failed },
 *     kinds: [{ kind, …the same counts }], days: [{ day, …counts }], problems: [{ to, subject, at, what }] }
 *   { configured: true, state: 'not_configured' | 'restricted' | 'unavailable' }
 *
 * Nothing is stored. An address that bounced or called an email spam is named,
 * so an admin can put it right; the others are only counted. Owners and
 * editors see the addresses; a viewer sees them shortened.
 */
import { adminJson } from '../../_lib/admin';
import { adminGet } from '../../_lib/adminRoute';
import { roleAllows } from '../../_lib/adminAuth';
import { kindOfSubject, listSent, type EmailEnv, type SentEmail } from '../../_lib/email';

export interface EmailCounts { sent: number; delivered: number; opened: number; bounced: number; spam: number; waiting: number; failed: number }
const none = (): EmailCounts => ({ sent: 0, delivered: 0, opened: 0, bounced: 0, spam: 0, waiting: 0, failed: 0 });

/** The last thing known of an email, as one of the counts. An opened email was delivered too. */
export function outcomeOf(last: string): keyof Omit<EmailCounts, 'sent'> {
  if (last === 'opened' || last === 'clicked') return 'opened';
  if (last === 'delivered') return 'delivered';
  if (last === 'bounced') return 'bounced';
  if (last === 'complained') return 'spam';
  if (last === 'failed' || last === 'canceled' || last === 'suppressed') return 'failed';
  return 'waiting';
}
function count(c: EmailCounts, last: string): void {
  c.sent += 1;
  const o = outcomeOf(last);
  c[o] += 1;
  // Someone who opened it, or called it spam, did receive it.
  if (o === 'opened' || o === 'spam') c.delivered += 1;
}
const day = (at: string): string => new Date(Date.parse(at) + 330 * 60_000).toISOString().slice(0, 10);
const shorten = (a: string): string => a.replace(/^([^@]{1,2})[^@]*/, '$1…');

export function summarize(emails: SentEmail[], fullAddresses: boolean) {
  const totals = none();
  const kinds = new Map<string, EmailCounts>();
  const days = new Map<string, EmailCounts>();
  const problems: Array<{ to: string; subject: string; at: string; what: string }> = [];
  for (const e of emails) {
    const kind = kindOfSubject(e.subject);
    for (const [map, key] of [[kinds, kind], [days, day(e.at)]] as const) {
      const c = map.get(key) ?? none();
      count(c, e.last);
      map.set(key, c);
    }
    count(totals, e.last);
    const o = outcomeOf(e.last);
    // A sign-in code is a secret for as long as it lives: its subject is not shown.
    if (o === 'bounced' || o === 'spam' || o === 'failed') problems.push({ to: e.to.map((a) => (fullAddresses ? a : shorten(a))).join(', '), subject: kind === 'code' ? 'Sign-in code' : e.subject, at: e.at, what: o });
  }
  return {
    totals, problems: problems.slice(0, 100),
    kinds: [...kinds].map(([kind, c]) => ({ kind, ...c })).sort((a, b) => b.sent - a.sent),
    days: [...days].map(([d, c]) => ({ day: d, ...c })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

export const onRequestGet = adminGet(async ({ env, me }) => {
  const r = await listSent(env as EmailEnv);
  if (!r.ok) return adminJson({ configured: true, state: r.error });
  return adminJson({ configured: true, state: 'ok', from: r.emails[r.emails.length - 1]?.at ?? null, to: r.emails[0]?.at ?? null, more: r.more, ...summarize(r.emails, roleAllows(me.role, 'editor')) });
});
