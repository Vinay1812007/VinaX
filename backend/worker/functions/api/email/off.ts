/**
 * The "Stop these emails" link (_lib/emailOff.ts).
 *
 * GET  /api/email/off?t=token  → a small page with one button. Opening the
 *      link changes nothing: mail scanners open every link in an email.
 * POST /api/email/off?t=token  → switches them off (a mail app's own
 *      "Unsubscribe", RFC 8058, posts here too); with `on=1` in the form,
 *      back on.
 */
import { db, dbConfigured, q, type DbEnv } from '../../_lib/db';
import { escapeHtml, SITE } from '../../_lib/email';
import { accountOfToken, type EmailOffEnv } from '../../_lib/emailOff';
import { rateLimit } from '../../_lib/ratelimit';

type Env = DbEnv & EmailOffEnv;

function page(title: string, text: string, status: number, button?: { label: string; on: boolean }): Response {
  const form = button ? `<form method="post">${button.on ? '<input type="hidden" name="on" value="1">' : ''}<button>${escapeHtml(button.label)}</button></form>` : '';
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>${escapeHtml(title)} · VinaX Music</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0a0a;color:#e6e6e6;font:16px/1.6 system-ui,sans-serif}main{max-width:420px;margin:16px;padding:32px;border-radius:16px;background:#181818}h1{margin:0 0 8px;font-size:24px;line-height:1.25;color:#fff}p{margin:0 0 20px}button{min-height:48px;padding:0 24px;border:0;border-radius:99px;background:#05d495;color:#000;font:700 16px system-ui,sans-serif;cursor:pointer}a{color:#05d495}</style></head>
<body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p>${form}<p style="margin:20px 0 0"><a href="${SITE}">Open VinaX Music</a></p></main></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' } },
  );
}
const BAD = (): Response => page('This link does not work', 'It may have been cut short by the mail app. Reply to the email instead and we will stop them for you.', 400);

async function who(request: Request, env: Env): Promise<string | null> {
  return accountOfToken(env, new URL(request.url).searchParams.get('t'));
}

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }): Promise<Response> =>
  (await who(request, env))
    ? page('Stop these emails?', 'VinaX Music will not write to you when you have been away for a while. Emails about your account, like sign-in alerts and codes, still come.', 200, { label: 'Stop these emails', on: false })
    : BAD();

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const limited = rateLimit(request, 'email-off', { capacity: 20, refillPerMinute: 20 }, env);
  if (limited) return limited;
  const account = await who(request, env);
  if (!account) return BAD();
  const on = /(?:^|&)on=1(?:&|$)/.test(await request.text().catch(() => ''));
  const r = dbConfigured(env) ? await db.update(env, 'accounts', q().eq('id', account), { email_off_at: on ? null : new Date().toISOString() }) : null;
  if (!r?.ok) return page('That did not work', 'Please try again in a minute, or reply to the email and we will stop them for you.', 503, { label: 'Try again', on });
  return on
    ? page('They are back on', 'VinaX Music may write to you once when you have been away for a month.', 200)
    : page('Done, no more of these', 'Emails about your account, like sign-in alerts and codes, still come.', 200, { label: 'Turn them back on', on: true });
};
