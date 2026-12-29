/** Passkeys (schema 37), with a pretend phone that makes and uses real keys. */
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { issueSession, readSession, forgetBlocked } from '../functions/_lib/googleAuth';
import { rpIdOf } from '../functions/_lib/webauthn';
import * as passkey from '../functions/api/auth/passkey';
import * as devices from '../functions/api/auth/devices';
import * as me from '../functions/api/auth/me';
import { DB_ENV, fakeDb, type FakeDb } from './helpers/fakeDb';

const ENV = { ...DB_ENV, GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', AUTH_SECRET: 'auth-secret' };
const SITE = 'https://www.vinaxmusic.online';
let ip = 0;
let fake: FakeDb;
const call = async (route: { onRequestGet: unknown; onRequestPost: unknown }, body: unknown, session: string | null) => {
  const h = (body ? route.onRequestPost : route.onRequestGet) as (c: unknown) => Promise<Response>;
  const r = await h({ env: ENV, request: new Request(`${SITE}/api/auth/x`, { method: body ? 'POST' : 'GET', headers: { origin: SITE, 'content-type': 'application/json', 'cf-connecting-ip': `10.72.0.${++ip % 250}`, ...(session ? { authorization: `Bearer ${session}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, body: (await r.json()) as Record<string, any> };
};

const u = (b: Buffer): string => b.toString('base64url');
const bytes = (b: Buffer): Buffer => Buffer.concat([b.length < 24 ? Buffer.from([0x40 | b.length]) : b.length < 256 ? Buffer.from([0x58, b.length]) : Buffer.from([0x59, b.length >> 8, b.length & 255]), b]);
const text = (s: string): Buffer => Buffer.concat([Buffer.from([0x60 | s.length]), Buffer.from(s)]);
/** One phone: makes a credential and signs with it, as a browser hands them on. */
function phone(rpId = 'vinaxmusic.online', origin = SITE) {
  const id = randomBytes(32);
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }) as { privateKey: KeyObject; publicKey: KeyObject };
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]), bytes(Buffer.from(jwk.x, 'base64url')), Buffer.from([0x22]), bytes(Buffer.from(jwk.y, 'base64url'))]);
  let counter = 0;
  const auth = (flags: number, extra = Buffer.alloc(0)): Buffer => { const n = Buffer.alloc(4); n.writeUInt32BE(counter); return Buffer.concat([createHash('sha256').update(rpId).digest(), Buffer.from([flags]), n, extra]); };
  const client = (type: string, challenge: string): Buffer => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  return {
    id: u(id),
    make(challenge: string, flags = 0x45) {
      const data = auth(flags, Buffer.concat([Buffer.alloc(16), Buffer.from([0, 32]), id, cose]));
      return { clientData: u(client('webauthn.create', challenge)), attestation: u(Buffer.concat([Buffer.from([0xa3]), text('fmt'), text('none'), text('attStmt'), Buffer.from([0xa0]), text('authData'), bytes(data)])) };
    },
    use(challenge: string, flags = 0x05, step = 1) {
      counter += step;
      const c = client('webauthn.get', challenge), a = auth(flags);
      return { id: u(id), clientData: u(c), authData: u(a), signature: u(sign('sha256', Buffer.concat([a, createHash('sha256').update(c).digest()]), privateKey)) };
    },
  };
}
const add = async (session: string, p: ReturnType<typeof phone>, flags?: number) => {
  const start = await call(passkey, { action: 'add-start' }, session);
  return call(passkey, { action: 'add', name: 'My phone', ...p.make(start.body.challenge, flags) }, session);
};
const signIn = async (answer: (challenge: string) => object) => call(passkey, { action: 'sign-in', ...answer((await call(passkey, { action: 'start' }, null)).body.challenge) }, null);

beforeEach(() => {
  forgetBlocked();
  fake = fakeDb({ accounts: [{ id: '111', name: 'Asha', email: 'asha@example.com', email_verified: true, picture: null, last_seen: new Date().toISOString(), blocked_at: null, sessions_from: null }] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('passkeys', () => {
  it('one added from Settings signs in on its own, again and again', async () => {
    const session = (await issueSession(ENV, '111'))!;
    const p = phone();
    expect(await add(session, p)).toMatchObject({ status: 200, body: { passkeys: [{ id: p.id, name: 'My phone' }] } });
    for (let i = 0; i < 2; i += 1) {
      const r = await signIn((c) => p.use(c));
      expect(r).toMatchObject({ status: 200, body: { method: 'passkey', user: { name: 'Asha' } } });
      expect(await readSession(ENV, r.body.session)).toBe('111');
    }
  });
  it('refuses a replay, another key’s signature, another site, an unlocked-by-nobody answer and a counter that goes back', async () => {
    const p = phone();
    await add((await issueSession(ENV, '111'))!, p);
    let sent: object = {};
    expect((await signIn((c) => (sent = p.use(c)))).status).toBe(200);
    expect((await call(passkey, { action: 'sign-in', ...sent }, null)).status).toBe(401);
    expect((await signIn((c) => ({ ...phone().use(c), id: p.id }))).status).toBe(401);
    expect((await signIn((c) => p.use(c, 0x01))).status).toBe(401);
    expect((await signIn((c) => p.use(c, 0x05, -1))).status).toBe(401);
    expect((await signIn(() => p.use(Buffer.from('made-up.9999999999999.in.x').toString('base64url')))).status).toBe(401);
    const s = (await issueSession(ENV, '111'))!;
    expect((await add(s, phone('evil.example', 'https://evil.example'))).status).toBe(400);
    expect((await add(s, phone('vinaxmusic.online', 'https://vinaxmusic.online.evil.example'))).status).toBe(400);
    expect((await add(s, phone(), 0x41))).toMatchObject({ status: 400 });
  });
  it('a challenge made for one account does not add a passkey to another, and is over after five minutes', async () => {
    const start = await call(passkey, { action: 'add-start' }, (await issueSession(ENV, '111'))!);
    fake.rows('accounts').push({ id: '222', name: 'Bo', email: 'b@example.com' });
    expect((await call(passkey, { action: 'add', ...phone().make(start.body.challenge) }, (await issueSession(ENV, '222'))!)).status).toBe(400);
    vi.useFakeTimers({ now: Date.now() + 6 * 60_000, toFake: ['Date'] });
    expect((await call(passkey, { action: 'add', ...phone().make(start.body.challenge) }, (await issueSession(ENV, '111'))!)).status).toBe(400);
  });
  it('is removed by its owner only', async () => {
    const p = phone();
    await add((await issueSession(ENV, '111'))!, p);
    await call(passkey, { action: 'remove', id: p.id }, (await issueSession(ENV, '222'))!);
    expect(fake.rows('passkeys')).toHaveLength(1);
    expect((await call(passkey, { action: 'remove', id: p.id }, (await issueSession(ENV, '111'))!)).body).toEqual({ passkeys: [] });
  });
  it('belongs to the site’s domain, and to nothing that only looks like it', () => {
    expect(rpIdOf('www.vinaxmusic.online')).toBe('vinaxmusic.online');
    expect(rpIdOf('evilvinaxmusic.online')).toBeNull();
    expect(rpIdOf('vinaxmusic.online.evil.example')).toBeNull();
  });
});

describe('sign out everywhere', () => {
  it('ends every earlier session, keeps this one, and takes the person off the other devices’ notifications', async () => {
    fake.rows('push_devices').push({ target: 'a', account_id: '111' }, { target: 'b', account_id: '999' });
    const old = (await issueSession(ENV, '111', Date.now() - 60_000))!;
    const r = await call(devices, { action: 'sign-out-everywhere' }, old);
    expect(r.status).toBe(200);
    expect(await readSession(ENV, old)).toBeNull();
    expect(await readSession(ENV, r.body.session)).toBe('111');
    expect(await call(me, null, old)).toMatchObject({ status: 401, body: { reason: 'signed_out_everywhere' } });
    expect((await call(me, null, r.body.session)).status).toBe(200);
    expect(fake.rows('push_devices').map((d) => d.account_id)).toEqual([null, '999']);
  });
  it('lists sign-ins without an address on the network', async () => {
    fake.rows('sign_ins').push({ account_id: '111', at: '2026-12-29T10:00:00Z', ip: '1.2.3.4', browser: 'Chrome on Android', platform: 'web', app_version: '1.43.0', country: 'IN', region: 'Telangana', city: 'Hyderabad', new_device: true });
    const r = await call(devices, null, (await issueSession(ENV, '111'))!);
    expect(r.body.signIns).toHaveLength(1);
    expect(r.body.signIns[0].place).toContain('Hyderabad');
    expect(JSON.stringify(r.body)).not.toContain('1.2.3.4');
  });
});
