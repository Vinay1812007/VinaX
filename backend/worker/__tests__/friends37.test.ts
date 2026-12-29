/** Planned parties, friend notifications, puzzle scores, usage marks and email results (schema 37). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as pushSend from '../functions/_lib/pushSend';
import { alertFriends, messageOf, remindHosts, sendFriendAlerts } from '../functions/_lib/friendAlerts';
import { issueSession, forgetBlocked } from '../functions/_lib/googleAuth';
import { kindOfSubject, listSent } from '../functions/_lib/email';
import { summarize } from '../functions/api/admin/email-results';
import * as events from '../functions/api/events';
import * as follow from '../functions/api/follow';
import * as party from '../functions/api/party';
import * as profile from '../functions/api/profile';
import * as puzzle from '../functions/api/puzzle-scores';
import * as shared from '../functions/api/shared-playlist/[id]';
import { DB_ENV, fakeDb, type DbCall, type FakeDb } from './helpers/fakeDb';

const ENV = { ...DB_ENV, GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', AUTH_SECRET: 'auth-secret', DEVICE_ID_SECRET: 'd' };
let ip = 0;
let fake: FakeDb;
const sent: Array<{ to: unknown[]; title: string; link: string }> = [];
const call = async (route: object, method: 'GET' | 'POST' | 'PUT', path: string, sub: string | null, body?: unknown, params?: object) => {
  const h = (route as Record<string, (c: unknown) => Promise<Response>>)[`onRequest${method[0]}${method.slice(1).toLowerCase()}`];
  const r = await h({ env: ENV, params, request: new Request(`https://x.test${path}`, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.73.${(++ip / 250) | 0}.${ip % 250}`, ...(sub ? { authorization: `Bearer ${await issueSession(ENV, sub)}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, body: (await r.json().catch(() => null)) as Record<string, any> };
};
const iso = (inMs = 0): string => new Date(Date.now() + inMs).toISOString();
const prof = (account_id: string, over = {}) => ({ account_id, handle: `h${account_id}aa`, public: true, bio: null, summary: {}, now_playing: null, share_now: false, share_jam: true, share_puzzle: true, jam_code: null, updated_at: iso(), ...over });
const both = (a: string, b: string) => [{ follower_id: a, followee_id: b }, { follower_id: b, followee_id: a }];

beforeEach(() => {
  forgetBlocked();
  sent.length = 0;
  vi.spyOn(pushSend, 'fanOut').mockImplementation(async (_e, to, msg) => { sent.push({ to: to.map((d) => d.account_id), title: msg.title, link: msg.link }); return { web: { total: 0, sent: 0, gone: 0, failed: {} }, fcm: { total: 1, sent: 1, failed: {}, error: null } }; });
  fake = fakeDb({
    accounts: ['1', '2', '3'].map((id) => ({ id, name: { 1: 'Asha', 2: 'Bo', 3: 'Cy' }[id], picture: null, alerts_off: [], blocked_at: null })),
    push_devices: ['1', '2', '3'].map((id) => ({ id, account_id: id, channel: 'fcm', target: `t${id}`, active: true })),
    rooms: [{ code: 'ROOM01', host_token: 'tok', updated_at: iso() }],
  });
  // As schema.sql's friend_alert_add does.
  fake.answer('rpc/friend_alert_add', (c: DbCall) => {
    const b = c.body as { p_account: string; p_kind: string; p_key: string; p_data: object; p_wait_minutes: number };
    const had = fake.rows('friend_alerts').find((r) => r.key === b.p_key);
    if (had) { if (had.sent_at) return Response.json(false); had.data = { ...(had.data as object), count: Number((had.data as { count: number }).count) + 1 }; return Response.json(true); }
    fake.rows('friend_alerts').push({ id: fake.rows('friend_alerts').length + 1, account_id: b.p_account, kind: b.p_kind, key: b.p_key, data: { ...b.p_data, count: 1 }, due_at: iso(b.p_wait_minutes * 60_000), sent_at: null });
    return Response.json(true);
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('planned parties', () => {
  const plan = async (over = {}) => (await call(party, 'POST', '/api/party', '1', { title: 'Friday songs', startsAt: iso(3_600_000), ...over }));
  it('is planned by its host, opened by link, and tells its guests once when the room opens', async () => {
    const { body } = await plan();
    const id = body.party.id as string;
    expect(body.party).toMatchObject({ title: 'Friday songs', host: 'Asha', mine: true, guests: 0, code: null });
    expect((await call(party, 'GET', `/api/party?id=${id}`, null)).body.party).toMatchObject({ host: 'Asha', mine: false, going: false });
    expect((await call(party, 'POST', '/api/party', '2', { action: 'going', id, on: true })).body.party).toMatchObject({ going: true, guests: 1 });
    expect((await call(party, 'POST', '/api/party', '2', { action: 'open', id, code: 'ROOM01', hostToken: 'tok' })).status).toBe(403);
    expect((await call(party, 'POST', '/api/party', '1', { action: 'open', id, code: 'ROOM01', hostToken: 'wrong' })).status).toBe(403);
    for (let i = 0; i < 2; i += 1) expect((await call(party, 'POST', '/api/party', '1', { action: 'open', id, code: 'ROOM01', hostToken: 'tok' })).body.party.code).toBe('ROOM01');
    expect(sent).toEqual([{ to: ['2'], title: 'Friday songs has started', link: `/party/${id}` }]);
    fake.rows('rooms').length = 0;
    expect((await call(party, 'GET', `/api/party?id=${id}`, null)).body.party.code).toBeNull();
  });
  it('refuses a time that has gone or is too far away, a party without a name, and somebody signed out', async () => {
    expect((await plan({ startsAt: iso(-3_600_000) })).status).toBe(400);
    expect((await plan({ startsAt: iso(90 * 86_400_000) })).status).toBe(400);
    expect((await plan({ title: '  ' })).status).toBe(400);
    expect((await call(party, 'POST', '/api/party', null, { title: 'x', startsAt: iso(60_000) })).status).toBe(401);
  });
  it('reminds the host once, shortly before', async () => {
    await plan({ startsAt: iso(10 * 60_000) });
    await plan({ startsAt: iso(60 * 60_000), title: 'Later' });
    expect(await remindHosts(ENV)).toBe(1);
    expect(await remindHosts(ENV)).toBe(0);
    expect(sent.map((s) => s.title)).toEqual(['Friday songs starts soon']);
  });
});

describe('notifications about friends', () => {
  it('a room shared with friends reaches people who follow each other, and nobody else', async () => {
    fake.rows('profiles').push(prof('1'));
    fake.rows('follows').push(...both('1', '2'), { follower_id: '3', followee_id: '1' });
    await call(profile, 'PUT', '/api/profile', '1', { jam: { code: 'ROOM01', hostToken: 'tok' } });
    expect(sent).toEqual([{ to: ['2'], title: 'Asha started a room', link: '/together?code=ROOM01' }]);
    await call(profile, 'PUT', '/api/profile', '1', { jam: { code: 'ROOM01', hostToken: 'tok' } });
    expect(sent).toHaveLength(1);
  });
  it('says nothing to someone who switched it off', async () => {
    fake.rows('accounts')[1].alerts_off = ['rooms'];
    await alertFriends(ENV, [{ account: '2', kind: 'rooms', key: 'k', data: {} }]);
    expect(sent).toEqual([]);
    expect(await sendFriendAlerts(ENV)).toMatchObject({ due: 0 });
  });
  it('songs added to a playlist gather for five minutes and go as one', async () => {
    fake.rows('shared_playlists').push({ id: 'abcdefghijkl', owner_id: '1', name: 'Road trip', songs: [], public: true, collab_token: 'tok', version: 1 });
    for (const id of ['s1', 's2', 's3']) expect((await call(shared, 'POST', '/x', '2', { token: 'tok', add: { id, title: id }, by: 'Bo' }, { id: 'abcdefghijkl' })).status).toBe(200);
    expect(sent).toEqual([]);
    fake.rows('friend_alerts')[0].due_at = iso(-1000);
    await sendFriendAlerts(ENV);
    expect(sent).toEqual([{ to: ['1'], title: 'Bo added 3 songs to Road trip', link: '/p/abcdefghijkl' }]);
  });
  it('names a new follower only when their profile may be seen', async () => {
    fake.rows('profiles').push(prof('1'), prof('2', { public: false }), prof('3'));
    await call(follow, 'POST', '/api/follow', '2', { handle: 'h1aa', on: true });
    expect(sent).toEqual([]);
    await call(follow, 'POST', '/api/follow', '3', { handle: 'h1aa', on: true });
    expect(sent.map((s) => s.title)).toEqual(['Cy started following you']);
  });
  it('one song is "a song"', () => expect(messageOf('playlists', { by: 'Bo', name: 'X', count: 1 }).title).toBe('Bo added a song to X'));
});

describe('puzzle scores', () => {
  beforeEach(() => {
    fake.rows('profiles').push(prof('1'), prof('2'), prof('3', { share_puzzle: false }));
    fake.rows('follows').push(...both('1', '2'), ...both('1', '3'));
    fake.rows('puzzle_scores').push({ account_id: '2', language: 'telugu', day: 8, tries: 2 }, { account_id: '3', language: 'telugu', day: 8, tries: 1 });
  });
  const get = (sub = '1') => call(puzzle, 'GET', '/api/puzzle-scores?language=telugu&day=8', sub);
  it('hides a friend’s result for a day until you have finished it', async () => {
    expect((await get()).body.friends).toEqual([{ handle: 'h2aa', name: 'Bo', picture: null, played7: 1, solved7: 1 }]);
    await call(puzzle, 'POST', '/api/puzzle-scores', '1', { language: 'telugu', day: 8, tries: null });
    expect((await get()).body.friends[0].tries).toBe(2);
  });
  it('keeps nothing for someone who does not compare, and shows them nothing', async () => {
    await call(puzzle, 'POST', '/api/puzzle-scores', '3', { language: 'telugu', day: 9, tries: 3 });
    expect(fake.rows('puzzle_scores')).toHaveLength(2);
    expect((await get('3')).body).toEqual({ share: false, friends: [] });
  });
  it('the first result of a day stands', async () => {
    await call(puzzle, 'POST', '/api/puzzle-scores', '2', { language: 'telugu', day: 8, tries: 1 });
    expect(fake.rows('puzzle_scores')[0].tries).toBe(2);
    expect((await call(puzzle, 'POST', '/api/puzzle-scores', '2', { language: 'telugu', day: 8, tries: 9 })).status).toBe(400);
  });
});

describe('usage marks', () => {
  const send = (message: string, consent = true) => events.onRequestPost({ env: ENV, request: new Request('https://x.test/api/events', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.74.0.${++ip % 250}`, ...(consent ? { 'x-vinax-consent': 'analytics' } : {}) }, body: JSON.stringify({ type: 'feature', message, deviceId: 'device-0001' }) }) });
  it('is one mark a day, only with consent, only for a feature we count, and never an event', async () => {
    await send('flow'); await send('flow'); await send('flow', false); await send('something-else');
    expect(fake.rows('feature_days')).toHaveLength(1);
    expect(fake.rows('feature_days')[0]).toMatchObject({ feature: 'flow', listener_id: expect.stringMatching(/^d_/) });
    expect(fake.rows('events')).toEqual([]);
  });
});

describe('email results', () => {
  it('counts what became of each email and names only the ones that failed', async () => {
    const row = (id: string, last_event: string, subject = 'Welcome to VinaX') => ({ id, to: [`${id}@example.com`], subject, created_at: '2026-12-29 10:00:00.000+00', last_event });
    vi.stubGlobal('fetch', vi.fn(async (u: string) => Response.json(u.includes('after=c') ? { has_more: false, data: [row('d', 'complained', '123456 is your VinaX code')] } : { has_more: true, data: [row('a', 'opened'), row('b', 'delivered'), row('c', 'bounced')] })));
    const r = await listSent({ RESEND_API_KEY: 'k' });
    if (!r.ok) throw new Error(r.error);
    const s = summarize(r.emails, false);
    expect(s.totals).toEqual({ sent: 4, delivered: 3, opened: 1, bounced: 1, spam: 1, waiting: 0, failed: 0 });
    expect(s.problems.map((p) => [p.to, p.subject, p.what])).toEqual([['c…@example.com', 'Welcome to VinaX', 'bounced'], ['d…@example.com', 'Sign-in code', 'spam']]);
  });
  it('says when the key may only send', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ name: 'restricted_api_key' }, { status: 401 })));
    expect(await listSent({ RESEND_API_KEY: 'k' })).toEqual({ ok: false, error: 'restricted' });
  });
  it('knows our emails by their subjects', () => {
    expect(['Welcome to VinaX', 'New device signed in to your VinaX account', '482913 is your VinaX code', 'VinaX last week: 3 h listened', '[Test] Hello', 'Hello'].map(kindOfSubject)).toEqual(['welcome', 'newSignIn', 'code', 'weeklySummary', 'test', 'message']);
  });
});
