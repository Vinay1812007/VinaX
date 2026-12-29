/** The email after a month away: who, once, when, and the link that stops it. Resend is never really called. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB_ENV, fakeDb } from './helpers/fakeDb';
import { runComeback } from '../functions/_lib/comeback';
import { comebackEmail, RESEND_BATCH_URL } from '../functions/_lib/email';
import { accountOfToken, emailOffToken } from '../functions/_lib/emailOff';
import { resetSettingsMemo } from '../functions/_lib/settings';
import { _resetRateLimitsForTests } from '../functions/_lib/ratelimit';
import { JOBS } from '../functions/_lib/jobs';
import * as off from '../functions/api/email/off';

const ENV = { AUTH_SECRET: 'auth-secret-for-tests', ...DB_ENV, RESEND_API_KEY: 're_test_key' };
const NOON = Date.UTC(2026, 11, 29, 6, 30);
const NIGHT = Date.UTC(2026, 11, 29, 20, 0); // 01:30 in India
const song = (id: string, title: string, artist: string) => ({ id, title, primaryArtists: [artist], featuredArtists: [] }) as never;
const search = async () => [song('s1', 'Song One', 'Anirudh'), song('s2', 'Other', 'Someone Else'), song('s3', 'Song Three', 'Anirudh')];

let batches: Array<Array<{ to: string[]; subject: string; text: string; headers: Record<string, string> }>> = [];
let answer: () => Response = () => new Response(JSON.stringify({ data: [] }), { status: 200 });
const outside = (url: string, init?: RequestInit): Response => {
  if (url !== RESEND_BATCH_URL) return new Response('{}', { status: 404 });
  batches.push(JSON.parse(String(init?.body)));
  return answer();
};
const PEOPLE = [
  { id: 'a1', name: 'Asha Rao', email: 'asha@example.com', lastActive: '2026-11-20T00:00:00Z', topArtist: 'Anirudh' },
  { id: 'a2', name: null, email: 'b@example.com', lastActive: '2026-11-19T00:00:00Z', topArtist: null },
];
const setup = (people: unknown[] = PEOPLE, sentToday = 0, settings: Record<string, unknown>[] = []) => {
  const fake = fakeDb({ accounts: [{ id: 'a1', comeback_at: null }, { id: 'a2', comeback_at: null }], settings, audit_log: [] }, outside);
  fake.answer('rpc/comeback_people', () => new Response(JSON.stringify({ waiting: people.length, sentToday, rows: people }), { status: 200, headers: { 'content-type': 'application/json' } }));
  return fake;
};

beforeEach(() => {
  batches = [];
  answer = () => new Response(JSON.stringify({ data: [] }), { status: 200 });
  resetSettingsMemo();
  _resetRateLimitsForTests();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the job', () => {
  it('is hourly', () => expect(JOBS.find((j) => j.id === 'comeback-email')).toMatchObject({ every: 60 }));

  it('writes to each person on their own, with their artist, songs and stop link, and marks them', async () => {
    const fake = setup();
    expect(await runComeback(ENV, NOON, search)).toMatchObject({ sent: 2, waiting: 0 });
    const [mail, second] = batches[0]!;
    expect(mail!.to).toEqual(['asha@example.com']);
    expect(mail!.subject).toBe('Asha, your music is waiting');
    expect(mail!.text).toContain('Song One');
    expect(mail!.text).not.toContain('Other');
    expect(mail!.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    const url = new URL(mail!.headers['List-Unsubscribe']!.slice(1, -1));
    expect(url.pathname).toBe('/api/email/off');
    expect(await accountOfToken(ENV, url.searchParams.get('t'))).toBe('a1');
    expect(url.href).not.toContain('asha');
    expect(second!.to).toEqual(['b@example.com']);
    expect(second!.text).not.toContain('null');
    expect(fake.rows('accounts').every((r) => r.comeback_at === new Date(NOON).toISOString())).toBe(true);
  });

  it('keeps to the day in India and to 40 a day', async () => {
    setup();
    expect(await runComeback(ENV, NIGHT, search)).toMatchObject({ waiting: 'daytime in India' });
    setup(PEOPLE, 39);
    expect(await runComeback(ENV, NOON, search)).toMatchObject({ sent: 1 });
    setup(PEOPLE, 40);
    expect(await runComeback(ENV, NOON, search)).toMatchObject({ sent: 0 });
    expect(batches).toHaveLength(1);
  });

  it('sends nothing when switched off, or without a secret to sign the stop link', async () => {
    setup(PEOPLE, 0, [{ key: 'email', value: { comeback: false }, updated_at: 't', updated_by: 'o' }]);
    expect(await runComeback(ENV, NOON, search)).toEqual({ off: 'switched off' });
    resetSettingsMemo();
    setup();
    expect(await runComeback({ ...ENV, AUTH_SECRET: undefined } as never, NOON, search)).toMatchObject({ off: expect.stringContaining('secret') });
    expect(batches).toHaveLength(0);
  });

  it('refused by Resend: tried again later; no answer: never twice', async () => {
    let fake = setup();
    answer = () => new Response(JSON.stringify({ name: 'daily_quota_exceeded' }), { status: 429 });
    await expect(runComeback(ENV, NOON, search)).rejects.toThrow(/refused/);
    expect(fake.rows('accounts')[0]!.comeback_at).toBeNull();
    fake = setup();
    answer = () => { throw new Error('socket'); };
    await expect(runComeback(ENV, NOON, search)).rejects.toThrow(/no answer/);
    expect(fake.rows('accounts')[0]!.comeback_at).not.toBeNull();
  });

  it('still writes when the catalogue is down', async () => {
    setup();
    expect(await runComeback(ENV, NOON, async () => { throw new Error('down'); })).toMatchObject({ sent: 2 });
    expect(batches[0]![0]!.text).toContain('Open VinaX Music');
  });

  it('escapes names and titles', () => {
    const e = comebackEmail('x@example.com', '<b>x</b>', { artist: '<i>a</i>', songs: [{ title: '<script>1</script>', href: 'https://x.test/?a="1"' }], stopUrl: 'https://x.test/s' });
    expect(e.html).not.toMatch(/<script>1|<i>a|<b>x/);
  });
});

describe('the stop link', () => {
  const call = async (method: 'GET' | 'POST', token: string, body = '') => {
    const request = new Request(`https://www.vinaxmusic.online/api/email/off?t=${token}`, method === 'POST' ? { method, body, headers: { 'content-type': 'application/x-www-form-urlencoded' } } : {});
    return method === 'GET' ? off.onRequestGet({ request, env: ENV }) : off.onRequestPost({ request, env: ENV });
  };
  it('opening it changes nothing; the button stops them, and can turn them back on', async () => {
    const fake = fakeDb({ accounts: [{ id: 'a1', email_off_at: null }] });
    const token = (await emailOffToken(ENV, 'a1'))!;
    const seen = await call('GET', token);
    expect(await seen.text()).toContain('Stop these emails');
    expect(fake.rows('accounts')[0]!.email_off_at).toBeNull();
    expect((await call('POST', token, 'List-Unsubscribe=One-Click')).status).toBe(200);
    expect(fake.rows('accounts')[0]!.email_off_at).toBeTruthy();
    await call('POST', token, 'on=1');
    expect(fake.rows('accounts')[0]!.email_off_at).toBeNull();
  });
  it('a changed or foreign token does nothing', async () => {
    const fake = fakeDb({ accounts: [{ id: 'a1', email_off_at: null }, { id: 'a2', email_off_at: null }] });
    const token = (await emailOffToken(ENV, 'a1'))!;
    const forged = `${btoa('a2').replace(/=+$/, '')}.${token.split('.')[1]}`;
    for (const t of [forged, `${token}x`, '', 'nope', (await emailOffToken({ AUTH_SECRET: 'another-secret-for-tests' } as never, 'a1'))!]) expect((await call('POST', t)).status).toBe(400);
    expect(fake.rows('accounts').every((r) => r.email_off_at === null)).toBe(true);
  });
});
