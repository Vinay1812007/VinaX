/**
 * VinaX AI — a connector's key at rest. AES-256-GCM with a key derived from
 * the Worker's session secret (AUTH_SECRET), a fresh IV per value; the
 * database holds only the sealed form, and the plain value is read back
 * only when a connector is called. Nothing is logged.
 */
import { sessionSecret, type AuthEnv } from '../../googleAuth';

const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;

async function keyFor(env: AuthEnv): Promise<CryptoKey | null> {
  const secret = sessionSecret(env);
  if (!secret) return null;
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`vinax-connector-secret:${secret}`));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** `v1.<iv>.<ciphertext>` (base64), or null without a secret to seal with. */
export async function sealSecret(env: AuthEnv, plain: string): Promise<string | null> {
  const key = await keyFor(env);
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain)));
  return `v1.${b64(iv)}.${b64(data)}`;
}

/** The plain value, or null when it cannot be opened (another secret, a damaged value). */
export async function openSecret(env: AuthEnv, sealed: string): Promise<string | null> {
  const parts = sealed.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const key = await keyFor(env);
  if (!key) return null;
  try {
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(parts[1]) }, key, unb64(parts[2]));
    return dec.decode(data);
  } catch {
    return null;
  }
}
