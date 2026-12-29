// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addPasskey, fromB64url, passkeyMessage, passkeysHere, signInWithPasskey, toB64url } from './passkey';
import { signOutEverywhere } from './devices';
import { currentAccount, setAccount } from './google';

const bytes = (...n: number[]): ArrayBuffer => new Uint8Array(n).buffer;
const answers = (...list: Array<[number, unknown]>) => {
  const calls: Array<{ url: string; body: Record<string, unknown>; auth: string | null }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get('authorization') });
    const [status, json] = list.shift()!;
    return new Response(JSON.stringify(json), { status });
  }));
  return calls;
};
const credentials = { get: vi.fn(), create: vi.fn() };

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('PublicKeyCredential', class {});
  Object.defineProperty(navigator, 'credentials', { value: credentials, configurable: true });
  credentials.get.mockReset();
  credentials.create.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('passkeys in the app', () => {
  it('base64url goes both ways', () => {
    expect(toB64url(bytes(251, 255, 0, 1))).toBe('-_8AAQ');
    expect([...fromB64url('-_8AAQ')]).toEqual([251, 255, 0, 1]);
  });

  it('signs in with what the device signed', async () => {
    const calls = answers([200, { challenge: 'AQID', rpId: 'vinaxmusic.online' }], [200, { session: 'vx1.new', user: { id: 'g1', name: 'Asha' } }]);
    credentials.get.mockResolvedValue({ id: 'cred', response: { clientDataJSON: bytes(1), authenticatorData: bytes(2), signature: bytes(3) } });
    expect(passkeysHere()).toBe(true);
    expect(await signInWithPasskey()).toBe('ok');
    expect(credentials.get.mock.calls[0][0].publicKey).toMatchObject({ rpId: 'vinaxmusic.online', userVerification: 'required' });
    expect(calls[1].body).toMatchObject({ action: 'sign-in', id: 'cred', clientData: 'AQ', authData: 'Ag', signature: 'Aw' });
    expect(currentAccount()).toMatchObject({ session: 'vx1.new', via: 'passkey' });
  });

  it('a closed dialog is no error, a passkey the server forgot is explained', async () => {
    answers([200, { challenge: 'AQID', rpId: 'x' }]);
    credentials.get.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    expect(passkeyMessage(await signInWithPasskey())).toBeNull();
    answers([200, { challenge: 'AQID', rpId: 'x' }], [401, { error: 'bad_passkey' }]);
    credentials.get.mockResolvedValue({ id: 'cred', response: { clientDataJSON: bytes(1), authenticatorData: bytes(2), signature: bytes(3) } });
    expect(passkeyMessage(await signInWithPasskey())).toMatch(/does not know that passkey/);
    expect(currentAccount()).toBeNull();
  });

  it('adds one that the device can find by itself, and never the same device twice', async () => {
    setAccount({ session: 'vx1.a', user: { id: 'g1' } } as never);
    const calls = answers([200, { challenge: 'AQID', rpId: 'x', user: { id: 'Zw', name: 'a@b.c', displayName: 'Asha' }, exclude: ['AQ'] }], [200, { passkeys: [{ id: 'n' }] }]);
    credentials.create.mockResolvedValue({ response: { clientDataJSON: bytes(1), attestationObject: bytes(2) } });
    expect(await addPasskey('Chrome on Mac')).toEqual({ result: 'ok', passkeys: [{ id: 'n' }] });
    const asked = credentials.create.mock.calls[0][0].publicKey;
    expect(asked.authenticatorSelection).toMatchObject({ residentKey: 'required', userVerification: 'required' });
    expect(asked.excludeCredentials).toHaveLength(1);
    expect(calls.map((c) => c.auth)).toEqual(['Bearer vx1.a', 'Bearer vx1.a']);
  });
});

describe('sign out everywhere', () => {
  it('keeps this device signed in with its new session', async () => {
    setAccount({ session: 'vx1.old', user: { id: 'g1' } } as never);
    answers([200, { session: 'vx1.new' }]);
    expect(await signOutEverywhere()).toBe(true);
    expect(currentAccount()?.session).toBe('vx1.new');
    answers([503, { error: 'unavailable' }]);
    expect(await signOutEverywhere()).toBe(false);
    expect(currentAccount()?.session).toBe('vx1.new');
  });
});
