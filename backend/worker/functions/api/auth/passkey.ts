/**
 * Passkeys (schema 37): sign in with a fingerprint, a face or the device's PIN.
 *
 * GET  /api/auth/passkey                   (session) → 200 { passkeys: [{ id, name, createdAt, lastUsedAt }] }
 * POST { action: 'start' }                 → 200 { challenge, rpId }                     signing in: any passkey of this site
 * POST { action: 'sign-in', id, clientData, authData, signature, …device fields } → what every sign-in answers (_lib/signIn.ts)
 *        401 { error: 'bad_passkey' } · 403 { error: 'blocked' }
 * POST { action: 'add-start' }             (session) → 200 { challenge, rpId, user: { id, name, displayName }, exclude: [id] }
 * POST { action: 'add', clientData, attestation, name? }  (session) → 200 { passkeys }  · 409 too_many / taken
 * POST { action: 'remove', id }            (session) → 200 { passkeys }
 *   400 bad_request · 401 signed_out · 503 not_configured / unavailable
 *
 * A passkey belongs to an account that exists already: it is added from
 * Settings, never used to make an account. Only its public half is stored.
 */
import { bearer, readSession, sessionSecret } from '../../_lib/googleAuth';
import { accountOf, CORS, json } from '../../_lib/authShared';
import { readJsonCapped } from '../../_lib/body';
import { db, dbConfigured, q, type DbEnv } from '../../_lib/db';
import { clip } from '../../_lib/edge';
import { rateLimitAsync } from '../../_lib/ratelimit';
import { finishSignIn, type SignInCtx } from '../../_lib/signIn';
import { b64url, checkPasskey, newChallenge, readNewPasskey, rpIdOf } from '../../_lib/webauthn';

interface PasskeyRow { id: string; account_id: string; public_key: JsonWebKey; counter: number; name: string | null; created_at: string; last_used_at: string | null; last_challenge: string | null }
export const MAX_PASSKEYS = 10;
const ID = /^[A-Za-z0-9_-]{20,1400}$/;

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: CORS });

async function listed(env: DbEnv, account: string): Promise<Response> {
  const r = await db.select<PasskeyRow>(env, 'passkeys', q().eq('account_id', account).select('id,name,created_at,last_used_at').order('created_at', 'desc').limit(MAX_PASSKEYS));
  return r.ok ? json({ passkeys: r.rows.map((p) => ({ id: p.id, name: p.name, createdAt: p.created_at, lastUsedAt: p.last_used_at })) }) : json({ error: 'unavailable' }, 503);
}

export const onRequestGet = async (ctx: SignInCtx): Promise<Response> => {
  const { request, env } = ctx;
  const sub = await readSession(env, bearer(request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  return dbConfigured(env) ? listed(env, sub) : json({ error: 'not_configured' }, 503);
};

export const onRequestPost = async (ctx: SignInCtx): Promise<Response> => {
  const { request, env } = ctx;
  const limited = await rateLimitAsync(request, 'auth-passkey', { capacity: 20, refillPerMinute: 10 }, env);
  if (limited) return limited;
  const secret = sessionSecret(env);
  // The page's own address: an API host answers for the site it serves.
  const rpId = rpIdOf(new URL(request.headers.get('origin') ?? request.url).hostname);
  if (!secret || !dbConfigured(env) || !rpId) return json({ error: 'not_configured' }, 503);
  const read = await readJsonCapped<Record<string, unknown> | null>(request, 100_000);
  const body = read.ok && read.value && typeof read.value === 'object' ? read.value : null;
  if (!body) return json({ error: 'bad_request' }, 400);

  if (body.action === 'start') return json({ challenge: await newChallenge(secret, 'in'), rpId });

  if (body.action === 'sign-in') {
    const id = typeof body.id === 'string' && ID.test(body.id) ? body.id : null;
    if (!id) return json({ error: 'bad_request' }, 400);
    const found = await db.one<PasskeyRow>(env, 'passkeys', q().eq('id', id));
    if (!found.ok) return json({ error: 'unavailable' }, 503);
    const key = found.value;
    const ok = key ? await checkPasskey(body, { publicKey: key.public_key, counter: Number(key.counter) || 0 }, { secret, rpId, purpose: 'in' }) : null;
    if (!key || !ok || key.last_challenge === ok.challenge) return json({ error: 'bad_passkey' }, 401);
    // Claimed on the row as it was read: the same answer sent twice at once signs in once.
    const mark = q().eq('id', id);
    if (key.last_challenge === null) mark.is('last_challenge', 'null');
    else mark.eq('last_challenge', key.last_challenge);
    const used = await db.update<{ id: string }>(env, 'passkeys', mark, { counter: ok.counter, last_challenge: ok.challenge, last_used_at: new Date().toISOString() }, { returning: true });
    if (!used.ok) return json({ error: 'unavailable' }, 503);
    if (!used.rows.length) return json({ error: 'bad_passkey' }, 401);
    const acc = await accountOf(env, key.account_id);
    if (!acc.ok) return json({ error: 'unavailable' }, 503);
    if (!acc.value) return json({ error: 'bad_passkey' }, 401);
    const a = acc.value;
    return finishSignIn(ctx, { id: a.id, email: a.email, emailVerified: a.email_verified, name: a.name, picture: a.picture }, body, 'passkey');
  }

  const sub = await readSession(env, bearer(request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  const mine = await db.select<{ id: string }>(env, 'passkeys', q().eq('account_id', sub).select('id').limit(MAX_PASSKEYS + 1));
  if (!mine.ok) return json({ error: 'unavailable' }, 503);

  if (body.action === 'add-start') {
    if (mine.rows.length >= MAX_PASSKEYS) return json({ error: 'too_many' }, 409);
    const acc = await accountOf(env, sub);
    if (!acc.ok) return json({ error: 'unavailable' }, 503);
    if (!acc.value) return json({ error: 'signed_out' }, 401);
    const name = acc.value.email ?? acc.value.name ?? 'VinaX';
    return json({ challenge: await newChallenge(secret, 'add', sub), rpId, user: { id: b64url(new TextEncoder().encode(sub)), name, displayName: acc.value.name ?? name }, exclude: mine.rows.map((p) => p.id) });
  }
  if (body.action === 'add') {
    if (mine.rows.length >= MAX_PASSKEYS) return json({ error: 'too_many' }, 409);
    const made = await readNewPasskey(body, { secret, rpId, purpose: 'add', who: sub });
    if (!made) return json({ error: 'bad_request' }, 400);
    const w = await db.insert(env, 'passkeys', { id: made.id, account_id: sub, public_key: made.publicKey, counter: made.counter, name: clip(body.name, 60) });
    if (!w.ok) return w.code === '23505' ? json({ error: 'taken' }, 409) : json({ error: 'unavailable' }, 503);
    return listed(env, sub);
  }
  if (body.action === 'remove') {
    const id = typeof body.id === 'string' && ID.test(body.id) ? body.id : null;
    if (!id) return json({ error: 'bad_request' }, 400);
    const w = await db.remove(env, 'passkeys', q().eq('id', id).eq('account_id', sub));
    return w.ok ? listed(env, sub) : json({ error: 'unavailable' }, 503);
  }
  return json({ error: 'bad_request' }, 400);
};
