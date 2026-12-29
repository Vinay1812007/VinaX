/**
 * Passkeys: sign in with a fingerprint, a face or the device's PIN
 * (backend/worker/functions/api/auth/passkey.ts; loaded only by the sign-in
 * page and Settings). The device keeps the secret half; the server gets a
 * public key when one is added, and a signature when it is used.
 */
import { isNativePlatform } from '@/services/native';
import { tr } from '@/i18n';
import { acceptSignIn, currentAccount, deviceFacts, ORIGIN } from './google';

export interface Passkey { id: string; name: string | null; createdAt: string; lastUsedAt: string | null }
export type PasskeyResult = 'ok' | 'cancelled' | 'unknown' | 'blocked' | 'taken' | 'too_many' | 'signed_out' | 'offline' | 'unavailable';

/** Can this browser use passkeys at all? (The Android app's web view cannot.) */
export const passkeysHere = (): boolean => typeof window !== 'undefined' && !isNativePlatform() && 'PublicKeyCredential' in window && !!navigator.credentials;

export function toB64url(buf: ArrayBuffer): string {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64url(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function post(body: Record<string, unknown>, session?: string): Promise<{ ok: boolean; json: Record<string, unknown> }> {
  const res = await fetch(`${ORIGIN}/api/auth/passkey`, { method: 'POST', headers: { 'content-type': 'application/json', ...(session ? { authorization: `Bearer ${session}` } : {}) }, body: JSON.stringify(body) });
  return { ok: res.ok, json: ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown> };
}

function failure(json: Record<string, unknown>): PasskeyResult {
  if (json.error === 'bad_passkey') return 'unknown';
  if (json.error === 'blocked' || json.error === 'taken' || json.error === 'too_many' || json.error === 'signed_out') return json.error;
  return 'unavailable';
}
/** The device's own dialog was closed, timed out, or already holds a passkey for this account. */
function refusal(e: unknown): PasskeyResult {
  const name = (e as { name?: unknown } | null)?.name;
  if (name === 'NotAllowedError' || name === 'AbortError') return 'cancelled';
  if (name === 'InvalidStateError') return 'taken';
  return navigator.onLine === false ? 'offline' : 'unavailable';
}

export async function signInWithPasskey(): Promise<PasskeyResult> {
  try {
    const start = await post({ action: 'start' });
    if (!start.ok) return failure(start.json);
    const cred = (await navigator.credentials.get({ publicKey: { challenge: fromB64url(String(start.json.challenge)), rpId: String(start.json.rpId), userVerification: 'required' } })) as PublicKeyCredential | null;
    if (!cred) return 'cancelled';
    const answer = cred.response as AuthenticatorAssertionResponse;
    const done = await post({ action: 'sign-in', id: cred.id, clientData: toB64url(answer.clientDataJSON), authData: toB64url(answer.authenticatorData), signature: toB64url(answer.signature), ...(await deviceFacts()) });
    if (!done.ok) return failure(done.json);
    return acceptSignIn(done.json, 'passkey') === 'ok' ? 'ok' : 'unavailable';
  } catch (e) {
    return refusal(e);
  }
}

const listOf = (json: Record<string, unknown>): Passkey[] => (Array.isArray(json.passkeys) ? (json.passkeys as Passkey[]) : []);

/** The account's passkeys; null when they could not be read. */
export async function myPasskeys(): Promise<Passkey[] | null> {
  const session = currentAccount()?.session;
  if (!session) return null;
  try {
    const res = await fetch(`${ORIGIN}/api/auth/passkey`, { headers: { authorization: `Bearer ${session}` }, cache: 'no-store' });
    return res.ok ? listOf((await res.json()) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function addPasskey(name: string): Promise<{ result: PasskeyResult; passkeys?: Passkey[] }> {
  const session = currentAccount()?.session;
  if (!session) return { result: 'signed_out' };
  try {
    const start = await post({ action: 'add-start' }, session);
    if (!start.ok) return { result: failure(start.json) };
    const o = start.json as { challenge: string; rpId: string; user: { id: string; name: string; displayName: string }; exclude?: string[] };
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: fromB64url(o.challenge),
        rp: { id: o.rpId, name: 'VinaX Music' },
        user: { id: fromB64url(o.user.id), name: o.user.name, displayName: o.user.displayName },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
        excludeCredentials: (o.exclude ?? []).map((id) => ({ type: 'public-key' as const, id: fromB64url(id) })),
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;
    if (!cred) return { result: 'cancelled' };
    const made = cred.response as AuthenticatorAttestationResponse;
    const done = await post({ action: 'add', clientData: toB64url(made.clientDataJSON), attestation: toB64url(made.attestationObject), name }, session);
    return done.ok ? { result: 'ok', passkeys: listOf(done.json) } : { result: failure(done.json) };
  } catch (e) {
    return { result: refusal(e) };
  }
}

export async function removePasskey(id: string): Promise<Passkey[] | null> {
  const session = currentAccount()?.session;
  if (!session) return null;
  try {
    const r = await post({ action: 'remove', id }, session);
    return r.ok ? listOf(r.json) : null;
  } catch {
    return null;
  }
}

/** The line shown for an outcome; null for 'ok' and for a dialog the listener closed. */
export function passkeyMessage(r: PasskeyResult): string | null {
  switch (r) {
    case 'ok':
    case 'cancelled': return null;
    case 'unknown': return tr('VinaX does not know that passkey any more. Sign in another way, then add it again in Settings.');
    case 'blocked': return tr('This account can’t sign in. Write to {email}.', { email: 'support@vinaxmusic.online' });
    case 'taken': return tr('This device already has a passkey for your account.');
    case 'too_many': return tr('You have 10 passkeys already. Remove one first.');
    case 'signed_out': return tr('You were signed out. Sign in again.');
    case 'offline': return tr('You’re offline — connect and try again.');
    default: return tr('Passkeys didn’t work just now. Try again, or sign in another way.');
  }
}
