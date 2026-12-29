/**
 * Passkeys: checking what a browser's `navigator.credentials` answers
 * (WebAuthn), with the platform's own cryptography and no library.
 *
 * Only what VinaX needs: a new credential's public key (ES256 or RS256; how
 * the phone made it is not asked, so no attestation is checked) and a sign-in
 * signature over our challenge. The person must have unlocked it
 * (fingerprint, face or PIN): both answers must carry the UV flag.
 *
 * A challenge is ours when its signature is: `<random>.<expiry>.<purpose>.<hmac>`,
 * good for five minutes. The passkeys row remembers the last one used, so an
 * answer signs in once.
 */
const enc = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

export const b64url = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function fromB64url(s: unknown, max = 8_192): Bytes | null {
  if (typeof s !== 'string' || !s || s.length > max || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}
const same = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i += 1) d |= a[i] ^ b[i];
  return d === 0;
};
const sha256 = async (b: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', b));

// ------------------------------------------------------------------ challenge

const CHALLENGE_MS = 5 * 60_000;
export type Purpose = 'add' | 'in';
async function seal(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(`passkey:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text))));
}
/** A challenge for the browser (base64url of its text). `who`: the account it is for, when adding. */
export async function newChallenge(secret: string, purpose: Purpose, who = '', now = Date.now()): Promise<string> {
  const body = `${b64url(crypto.getRandomValues(new Uint8Array(24)))}.${now + CHALLENGE_MS}.${purpose}`;
  return b64url(enc.encode(`${body}.${await seal(secret, `${body}.${who}`)}`));
}
async function challengeOk(secret: string, challenge: unknown, purpose: Purpose, who: string, now: number): Promise<boolean> {
  const raw = fromB64url(challenge, 600);
  if (!raw) return false;
  const [random, until, use, mac] = new TextDecoder().decode(raw).split('.');
  if (!random || use !== purpose || !mac || !(Number(until) > now)) return false;
  return same(enc.encode(mac), enc.encode(await seal(secret, `${random}.${until}.${use}.${who}`)));
}

// ------------------------------------------------------------------ CBOR (what a credential uses)

type Cbor = number | string | Bytes | Cbor[] | Map<Cbor, Cbor> | boolean | null;
/** One value at `at`, and where the next begins. Throws on anything unusual. */
function cbor(b: Bytes, at: number, depth = 0): [Cbor, number] {
  if (depth > 6 || at >= b.length) throw new Error('cbor');
  const major = b[at] >> 5;
  const info = b[at] & 31;
  let n = info;
  let i = at + 1;
  if (info >= 24) {
    const size = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : 0;
    if (!size || i + size > b.length) throw new Error('cbor');
    n = 0;
    for (let k = 0; k < size; k += 1) n = n * 256 + b[i + k];
    i += size;
  }
  if (major === 0) return [n, i];
  if (major === 1) return [-1 - n, i];
  if (major === 2 || major === 3) {
    if (i + n > b.length) throw new Error('cbor');
    const part = b.slice(i, i + n);
    return [major === 2 ? part : new TextDecoder().decode(part), i + n];
  }
  if (major === 4) {
    const out: Cbor[] = [];
    for (let k = 0; k < n; k += 1) { const [v, next] = cbor(b, i, depth + 1); out.push(v); i = next; }
    return [out, i];
  }
  if (major === 5) {
    const out = new Map<Cbor, Cbor>();
    for (let k = 0; k < n; k += 1) {
      const [key, a] = cbor(b, i, depth + 1);
      const [v, next] = cbor(b, a, depth + 1);
      out.set(key, v);
      i = next;
    }
    return [out, i];
  }
  if (major === 7 && info >= 20 && info <= 22) return [info === 20 ? false : info === 21 ? true : null, i];
  throw new Error('cbor');
}

/** A COSE public key as a JWK: P-256 for ES256, or RSA for RS256. */
function jwkOf(key: Cbor): JsonWebKey | null {
  if (!(key instanceof Map)) return null;
  const bytes = (k: number): Uint8Array | null => { const v = key.get(k); return v instanceof Uint8Array ? v : null; };
  if (key.get(1) === 2 && key.get(3) === -7 && key.get(-1) === 1) {
    const x = bytes(-2), y = bytes(-3);
    return x?.length === 32 && y?.length === 32 ? { kty: 'EC', crv: 'P-256', x: b64url(x), y: b64url(y) } : null;
  }
  if (key.get(1) === 3 && key.get(3) === -257) {
    const n = bytes(-1), e = bytes(-2);
    return n && e && n.length >= 256 && n.length <= 512 ? { kty: 'RSA', n: b64url(n), e: b64url(e) } : null;
  }
  return null;
}

// ------------------------------------------------------------------ the two answers

/** The site a passkey belongs to: the domain itself, so every VinaX address shares it; a local run its own host. */
export function rpIdOf(host: string): string | null {
  const h = host.toLowerCase().split(':')[0];
  if (h === 'vinaxmusic.online' || h.endsWith('.vinaxmusic.online')) return 'vinaxmusic.online';
  return h === 'localhost' ? h : null;
}

interface Asked { secret: string; rpId: string; purpose: Purpose; who?: string; now?: number }

async function clientOk(clientData: Bytes, type: string, o: Asked): Promise<string | null> {
  const c = JSON.parse(new TextDecoder().decode(clientData)) as { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  if (c.type !== type || c.crossOrigin === true || typeof c.origin !== 'string') return null;
  const from = new URL(c.origin);
  if (rpIdOf(from.hostname) !== o.rpId || (from.protocol !== 'https:' && o.rpId !== 'localhost')) return null;
  return (await challengeOk(o.secret, c.challenge, o.purpose, o.who ?? '', o.now ?? Date.now())) ? (c.challenge as string) : null;
}
/** The authenticator's own data: for our site, with the person there (UP) and unlocked (UV). */
async function authOk(auth: Bytes, rpId: string): Promise<boolean> {
  return auth.length >= 37 && same(auth.subarray(0, 32), await sha256(enc.encode(rpId))) && (auth[32] & 0x05) === 0x05;
}
const counterOf = (auth: Uint8Array): number => ((auth[33] << 24) | (auth[34] << 16) | (auth[35] << 8) | auth[36]) >>> 0;

export interface NewPasskey { id: string; publicKey: JsonWebKey; counter: number }
/** A new passkey from the browser's answer, or null when anything about it is wrong. Never throws. */
export async function readNewPasskey(body: { clientData?: unknown; attestation?: unknown }, o: Asked): Promise<NewPasskey | null> {
  try {
    const clientData = fromB64url(body.clientData), attestation = fromB64url(body.attestation, 60_000);
    if (!clientData || !attestation || !(await clientOk(clientData, 'webauthn.create', o))) return null;
    const [outer] = cbor(attestation, 0);
    const auth = outer instanceof Map ? outer.get('authData') : null;
    if (!(auth instanceof Uint8Array) || !(await authOk(auth, o.rpId)) || !(auth[32] & 0x40)) return null;
    const idLength = (auth[53] << 8) | auth[54];
    if (idLength < 16 || idLength > 1023 || auth.length < 55 + idLength) return null;
    const [key] = cbor(auth.slice(55 + idLength), 0);
    const publicKey = jwkOf(key);
    return publicKey ? { id: b64url(auth.slice(55, 55 + idLength)), publicKey, counter: counterOf(auth) } : null;
  } catch {
    return null;
  }
}

/** A DER ECDSA signature as the 64 bytes WebCrypto takes. */
function rawSignature(der: Bytes): Bytes | null {
  if (der[0] !== 0x30) return null;
  const out = new Uint8Array(new ArrayBuffer(64));
  let i = 2;
  for (let part = 0; part < 2; part += 1) {
    if (der[i] !== 0x02) return null;
    const len = der[i + 1];
    let v = der.subarray(i + 2, i + 2 + len);
    while (v.length > 32 && v[0] === 0) v = v.subarray(1);
    if (v.length > 32 || !v.length) return null;
    out.set(v, part * 32 + 32 - v.length);
    i += 2 + len;
  }
  return i === der.length ? out : null;
}

/** Did this passkey sign our challenge? Its new counter and the challenge, or null. Never throws. */
export async function checkPasskey(body: { clientData?: unknown; authData?: unknown; signature?: unknown }, key: { publicKey: JsonWebKey; counter: number }, o: Asked): Promise<{ counter: number; challenge: string } | null> {
  try {
    const clientData = fromB64url(body.clientData), auth = fromB64url(body.authData), sig = fromB64url(body.signature);
    if (!clientData || !auth || !sig) return null;
    const challenge = await clientOk(clientData, 'webauthn.get', o);
    if (!challenge || !(await authOk(auth, o.rpId))) return null;
    const hash = await sha256(clientData);
    const signed = new Uint8Array(new ArrayBuffer(auth.length + 32));
    signed.set(auth);
    signed.set(hash, auth.length);
    let ok = false;
    if (key.publicKey.kty === 'EC') {
      const raw = rawSignature(sig);
      const k = await crypto.subtle.importKey('jwk', { ...key.publicKey, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      ok = !!raw && (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, raw, signed));
    } else if (key.publicKey.kty === 'RSA') {
      const k = await crypto.subtle.importKey('jwk', { ...key.publicKey, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, sig, signed);
    }
    if (!ok) return null;
    // Phones that sync passkeys always say 0. One that counts must count up: a copy would not.
    const counter = counterOf(auth);
    if ((counter || key.counter) && counter <= key.counter) return null;
    return { counter, challenge };
  } catch {
    return null;
  }
}
