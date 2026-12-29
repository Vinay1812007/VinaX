/**
 * "Stop these emails": the link at the foot of an email VinaX sends on its own
 * account (the one after a month away). The link names the account by a signed
 * token, never by an address, so nobody can switch another person's emails off.
 * Account emails (codes, sign-in alerts) are not affected.
 */
import { identitySecret, type IdentityEnv } from './identity';

export interface EmailOffEnv extends IdentityEnv { AUTH_SECRET?: string }

const enc = new TextEncoder();
const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function sign(secret: string, id: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(`email-off:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(id)));
}

/** Null without the server's secret: then such an email must not go out at all. */
export async function emailOffToken(env: EmailOffEnv, account: string): Promise<string | null> {
  const secret = env.AUTH_SECRET?.trim() || identitySecret(env);
  return secret ? `${b64(enc.encode(account))}.${b64(await sign(secret, account))}` : null;
}

/** The account a token names, when we signed it. */
export async function accountOfToken(env: EmailOffEnv, token: unknown): Promise<string | null> {
  const m = typeof token === 'string' && token.length < 300 ? /^([\w-]+)\.([\w-]+)$/.exec(token) : null;
  if (!m) return null;
  let account: string;
  try {
    account = new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
  const want = (await emailOffToken(env, account))?.split('.')[1] ?? '';
  let diff = want.length ^ m[2].length;
  for (let i = 0; i < want.length; i += 1) diff |= want.charCodeAt(i) ^ (m[2].charCodeAt(i) || 0);
  return want && diff === 0 ? account : null;
}
