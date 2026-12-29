/**
 * Account emails (Resend) — what the console shows and its test button.
 *
 * GET  /api/admin/email → { configured, from, replyTo, settings, weekly }
 *        Any admin. `configured`: RESEND_API_KEY is set. `settings`: the
 *        `email` setting with its defaults (every email on). `weekly`: who
 *        the Monday summary goes to now ({ to, owners: true when the list
 *        is empty and it goes to every Owner }) and the last one sent
 *        ({ week, at, to } or null).
 *        `comeback`: the email after a month away: { waiting, sent, cameBack, stopped } or null.
 * POST /api/admin/email { action: 'comeback-test' } (owner) → that email, marked [Test], to the signed-in admin.
 * POST /api/admin/email { action: 'test' } (owner) → { ok, id } | 4xx/502 { error }
 *        Sends a test email to the signed-in admin (to the owners for a
 *        recovery-password session), whatever the setting says.
 *        503 not_configured without RESEND_API_KEY; 502 with Resend's error
 *        name when Resend refused it (an unverified sender domain is the
 *        usual one: `validation_error`).
 * POST /api/admin/email { action: 'weekly-test' } (owner) → { ok, id, to }
 *        Sends last week's summary now, marked [Test], to the signed-in admin
 *        (the owners for a recovery-password session). It does not count as
 *        the week's send.
 *
 * POST /api/admin/email { action: 'send', subject, message, button?: { label, link }, users?: [accountId], emails?: [address], dedupeKey?, dryRun?, test? } (owner)
 *        A message the owner writes to people they chose (Notifications › Send
 *        Email): chosen accounts and typed addresses add up, at most
 *        MAX_RECIPIENTS. Everyone gets their own email, so nobody sees the
 *        others. The button opens a page on VinaX only. `dedupeKey`: a second
 *        click within 24 hours sends nothing new (Resend's Idempotency-Key).
 *          dryRun → { dryRun, recipients: [{ id, email, name }], missing }  (sends nothing; `missing`: accounts with no address)
 *          test   → sends it to the signed-in admin only, subject marked [Test]
 *          else   → { ok, sent, to }; leaves an `email-send` row in the Change Log.
 *
 * The switches themselves are saved through POST /api/admin/settings
 * { key: 'email' } (owner only).
 */
import { adminJson, badRequest, dbFailure } from '../../_lib/admin';
import { adminGet, adminPost, type AdminPostCtx } from '../../_lib/adminRoute';
import { ownerEmails } from '../../_lib/adminAuth';
import { db, q } from '../../_lib/db';
import { clip } from '../../_lib/edge';
import { DEFAULT_FROM, DEFAULT_REPLY_TO, emailConfigured, emailSettingsOf, messageEmail, sendEmail, sendToEach, SITE, testEmail, type EmailEnv } from '../../_lib/email';
import { setting } from '../../_lib/settings';
import { comebackSummary, sendComebackTest } from '../../_lib/comeback';
import { lastWeeklySent, sendWeeklyTest, weeklyRecipients } from '../../_lib/weeklySummary';
import { isInternalLink } from './push';

export const MAX_RECIPIENTS = 50;
const SUBJECT_MAX = 150;
const MESSAGE_MAX = 5000;
const ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean) : []);

/** The chosen accounts and the typed addresses, one entry per address. */
async function recipientsOf(env: AdminPostCtx['env'], body: Record<string, unknown>) {
  const ids = [...new Set(strings(body.users).filter((id) => /^[\w-]{1,64}$/.test(id)))];
  const typed = [...new Set(strings(body.emails).map((e) => e.toLowerCase()))];
  const bad = typed.filter((e) => e.length > 254 || !ADDRESS.test(e));
  if (bad.length) return { error: badRequest('bad_email') };
  // Counted before anything is looked up, so a long list is refused, never cut short.
  if (ids.length + typed.length > MAX_RECIPIENTS) return { error: adminJson({ error: 'too_many', max: MAX_RECIPIENTS }, 400) };
  const found = ids.length ? await db.select<{ id: string; email: string | null; name: string | null }>(env, 'accounts', q().in('id', ids).select('id,email,name').limit(MAX_RECIPIENTS)) : null;
  if (found && !found.ok) return { error: dbFailure(found) };
  const people = new Map<string, { id: string | null; name: string | null }>();
  for (const a of found?.rows ?? []) if (a.email) people.set(a.email.toLowerCase(), { id: a.id, name: a.name });
  const missing = ids.length - (found?.rows.filter((a) => a.email).length ?? 0);
  for (const e of typed) if (!people.has(e)) people.set(e, { id: null, name: null });
  return { recipients: [...people].map(([email, who]) => ({ email, ...who })), missing };
}

async function sendMessage({ env, body, me, audit }: AdminPostCtx): Promise<Response> {
  const e = env as EmailEnv;
  const who = await recipientsOf(env, body);
  if (who.error) return who.error;
  if (body.dryRun === true) return adminJson({ dryRun: true, recipients: who.recipients, missing: who.missing });
  if (!emailConfigured(e)) return adminJson({ error: 'not_configured' }, 503);

  const subject = clip(body.subject, SUBJECT_MAX)?.replace(/\s+/g, ' ');
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!subject) return badRequest('subject_required');
  if (!message) return badRequest('message_required');
  if (message.length > MESSAGE_MAX) return badRequest('message_too_long');
  const b = body.button && typeof body.button === 'object' ? (body.button as Record<string, unknown>) : null;
  const label = clip(b?.label, 40);
  const link = clip(b?.link, 300);
  if (label && (!link || !isInternalLink(link))) return badRequest('bad_link');
  const email = messageEmail({ subject, message, button: label && link ? { label, href: new URL(link, SITE).toString() } : null });

  if (body.test === true) {
    const own = me.via === 'password' ? await ownerEmails(env as never) : [me.email];
    if (!own.length) return adminJson({ error: 'no_recipient' }, 409);
    const r = await sendEmail(e, { ...email, subject: `[Test] ${subject}`, to: own });
    return r.ok ? adminJson({ ok: true, test: true, to: own }) : adminJson({ error: r.error, status: r.status }, 502);
  }

  const to = who.recipients.map((r) => r.email);
  if (!to.length) return badRequest('no_recipient');
  const key = clip(body.dedupeKey, 80);
  const r = await sendToEach(e, to, { ...email, ...(key ? { idempotencyKey: `message/${key}` } : {}) });
  const people = `${to.length} ${to.length === 1 ? 'person' : 'people'}`;
  await audit({
    action: 'email-send',
    summary: r.ok ? `emailed "${subject}" to ${people}` : `email "${subject}" to ${people} failed (${r.error})`,
    target: to.length === 1 ? to[0] : people,
    after: { subject, message, to },
  });
  if (!r.ok) return adminJson({ error: r.error, status: r.status }, 502);
  return adminJson({ ok: true, sent: r.sent, to });
}

export const onRequestGet = adminGet(async ({ env }) => {
  const e = env as EmailEnv;
  const raw = await setting(env, 'email');
  const settings = emailSettingsOf(raw);
  const [to, last, comeback] = await Promise.all([weeklyRecipients(e, raw), lastWeeklySent(env), comebackSummary(env)]);
  return adminJson({
    configured: emailConfigured(e),
    from: e.EMAIL_FROM?.trim() || DEFAULT_FROM,
    replyTo: e.EMAIL_REPLY_TO?.trim() || DEFAULT_REPLY_TO,
    settings,
    weekly: { to, owners: !settings.weeklyTo.length, last },
    comeback,
  });
});

export const onRequestPost = adminPost(async (ctx) => {
  const { env, body, me, audit } = ctx;
  if (body.action === 'send') return sendMessage(ctx);
  if (body.action !== 'test' && body.action !== 'weekly-test' && body.action !== 'comeback-test') return badRequest('unknown_action');
  const e = env as EmailEnv;
  if (!emailConfigured(e)) return adminJson({ error: 'not_configured' }, 503);
  const to = me.via === 'password' ? await ownerEmails(env as never) : [me.email];
  if (!to.length) return adminJson({ error: 'no_recipient' }, 409);
  if (body.action === 'comeback-test') {
    const r = await sendComebackTest(env as never, to);
    await audit({ action: 'email-test', summary: r.ok ? `test "away for a month" email sent to ${to.join(', ')}` : `test "away for a month" email failed (${r.error})`, target: to.join(', ') });
    return r.ok ? adminJson({ ok: true, id: r.id, to }) : adminJson({ error: r.error, status: r.status }, 502);
  }
  if (body.action === 'weekly-test') {
    const r = await sendWeeklyTest(e, to);
    await audit({ action: 'email-test', summary: r.ok ? `test weekly summary sent to ${to.join(', ')}` : `test weekly summary failed (${r.error})`, target: to.join(', ') });
    if (!r.ok) return adminJson({ error: r.error, status: r.status }, 502);
    return adminJson({ ok: true, id: r.id, to });
  }
  const sent = await sendEmail(e, { ...testEmail(to[0]!, me.email === 'owner' ? 'The owner' : me.email), to });
  await audit({ action: 'email-test', summary: sent.ok ? `test email sent to ${to.join(', ')}` : `test email failed (${sent.error})`, target: to.join(', ') });
  if (!sent.ok) return adminJson({ error: sent.error, status: sent.status }, 502);
  return adminJson({ ok: true, id: sent.id, to });
}, { role: 'owner' });
