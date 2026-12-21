/**
 * 14.0 — Listen Together rooms on the new database: create answers the code
 * and the host token once, guests poll a count (never names), the host token
 * authorises update and end, a request goes through the atomic function, and
 * without a database both verbs answer 503 not_configured.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanIce, iceServers, liveLine, memberHandle, onRequestGet, onRequestOptions, onRequestPost, pushMoment, REACTION_EMOJI } from '../functions/api/room';
import { DB_ENV, fakeDb } from './helpers/fakeDb';

afterEach(() => vi.unstubAllGlobals());

let ip = 0;
const post = (body: unknown, env: object = DB_ENV) =>
  onRequestPost({ request: new Request('https://x.test/api/room', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.88.1.${++ip % 250}` }, body: JSON.stringify(body) }), env });
const get = (qs: string, env: object = DB_ENV) =>
  onRequestGet({ request: new Request(`https://x.test/api/room?${qs}`, { headers: { 'cf-connecting-ip': `10.88.2.${++ip % 250}` } }), env });

describe('/api/room without a database', () => {
  it('answers not_configured for GET and POST, with CORS, and fetches nothing', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const g = await get('code=ABC123', {});
    expect(g.status).toBe(503);
    expect(await g.json()).toEqual({ error: 'not_configured' });
    expect(g.headers.get('access-control-allow-origin')).toBe('*');
    expect((await post({ action: 'create' }, {})).status).toBe(503);
    expect((await onRequestOptions()).status).toBe(204);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('/api/room', () => {
  it('create answers a 6-character code and the host token, and the row never carries the raw song junk', async () => {
    const fake = fakeDb();
    const res = await post({ action: 'create', hostName: 'Vinay', song: { id: 's1', title: 'Orbit', subtitle: 'A', image: 'https://i/x.jpg', evil: { nested: true } } });
    expect(res.status).toBe(200);
    const out = (await res.json()) as { code: string; hostToken: string };
    expect(out.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(out.hostToken.length).toBeGreaterThan(30);
    const row = fake.rows('rooms')[0];
    expect(row.code).toBe(out.code);
    expect(row.host_token).toBe(out.hostToken);
    expect((row.current as { evil?: unknown }).evil).toBeUndefined();
    expect(fake.calls[0].prefer).toContain('ignore-duplicates');
  });

  it('a guest poll gets the room, a member count and reactions but no names or host token; the host gets names', async () => {
    const now = new Date().toISOString();
    const old = new Date(Date.now() - 60_000).toISOString();
    fakeDb({
      rooms: [{ code: 'ABC234', host_token: 'host-secret', host_name: 'Vinay', current: { id: 's1', title: 'Orbit' }, queue: [], requests: [{ song: { id: 's2' }, by: 'Guest' }], position: 12.5, playing: true, updated_at: now }],
      room_members: [
        { room_code: 'ABC234', member_id: 'g1', name: 'Guest One', last_seen: now, reaction: '🔥', reacted_at: now },
        { room_code: 'ABC234', member_id: 'g2', name: 'Gone', last_seen: old, reaction: null, reacted_at: null },
      ],
    });
    const guest = (await (await get('code=abc234')).json()) as Record<string, unknown>;
    expect(guest.room).toEqual({ host_name: 'Vinay', song: { id: 's1', title: 'Orbit' }, queue: [], requests: [{ song: { id: 's2' }, by: 'Guest' }], position: 12.5, playing: true, updated_at: now, messages: [], skipVotes: 0, guestControl: true, hostH: null });
    expect(guest.memberCount).toBe(1);
    expect(guest.reactions).toEqual([{ e: '🔥', at: now }]);
    expect(typeof guest.now).toBe('number');
    // How long the answer took to prepare: a follower takes it out of the round trip.
    expect(typeof guest.took).toBe('number');
    expect(guest.took).toBeGreaterThanOrEqual(0);
    expect(guest.members).toBeUndefined();
    expect(JSON.stringify(guest)).not.toContain('host-secret');
    const host = (await (await get('code=ABC234&hostToken=host-secret')).json()) as { members?: string[] };
    expect(host.members).toEqual(['Guest One']);
    const gone = (await (await get('code=ZZZ999')).json()) as { room: unknown; memberCount: number };
    expect(gone.room).toBeNull();
    expect(gone.memberCount).toBe(0);
  });

  it('update and end need the host token; update keeps requests the host did not consume', async () => {
    const fake = fakeDb({ rooms: [{ code: 'ABC234', host_token: 'host-secret', host_name: 'V', current: null, queue: [], requests: [{ song: { id: 's2' }, by: 'G' }, { song: { id: 's3' }, by: 'G' }], position: 0, playing: false, updated_at: 'x' }] });
    expect((await post({ action: 'update', code: 'ABC234', hostToken: 'wrong', song: null })).status).toBe(403);
    expect((await post({ action: 'end', code: 'ABC234' })).status).toBe(403);
    expect((await post({ action: 'update', code: 'NOPE00', hostToken: 'host-secret' })).status).toBe(404);
    const ok = await post({ action: 'update', code: 'ABC234', hostToken: 'host-secret', song: { id: 's9', title: 'Nine' }, queue: [{ song: { id: 'q1' }, by: null }], position: 40, playing: true, consumedIds: ['s2'] });
    // The host learns how long the server spent, to tell its own network delay.
    expect(await ok.json()).toEqual({ ok: true, took: expect.any(Number), stamps: true });
    // No `at`: the push is stamped when it arrives.
    expect(Math.abs(Date.parse(String(fake.rows('rooms')[0].updated_at)) - Date.now())).toBeLessThan(2000);
    const row = fake.rows('rooms')[0];
    expect(row.requests).toEqual([{ song: { id: 's3' }, by: 'G' }]);
    expect(row.playing).toBe(true);
    expect((row.current as { id: string }).id).toBe('s9');
    expect(await (await post({ action: 'end', code: 'ABC234', hostToken: 'host-secret' })).json()).toEqual({ ok: true });
    expect(fake.rows('rooms')).toHaveLength(0);
  });

  it('a host that knows the server clock says WHEN its position was read, and that becomes the room clock', async () => {
    const fake = fakeDb({ rooms: [{ code: 'ABC234', host_token: 'host-secret', host_name: 'V', current: { id: 's1' }, queue: [], requests: [], position: 0, playing: true, updated_at: 'x' }] });
    // Read 180 ms before the push arrived: the trip no longer counts as music played.
    const read = Date.now() - 180;
    await post({ action: 'update', code: 'ABC234', hostToken: 'host-secret', song: { id: 's1' }, position: 61.25, playing: true, at: read });
    const row = fake.rows('rooms')[0];
    expect(row.position).toBe(61.25);
    expect(Date.parse(String(row.updated_at))).toBe(read);
  });

  it('accepts that moment only near the push’s arrival', () => {
    const arrived = 1_800_000_000_000;
    expect(pushMoment(arrived - 180, arrived)).toBe(arrived - 180);
    expect(pushMoment(arrived - 180.4, arrived)).toBe(arrived - 180);
    // Not from long ago, not from the future, and never anything that is not a time.
    expect(pushMoment(arrived - 60_000, arrived)).toBe(arrived - 5000);
    expect(pushMoment(arrived + 60_000, arrived)).toBe(arrived + 100);
    expect(pushMoment('yesterday', arrived)).toBe(arrived);
    expect(pushMoment(Number.NaN, arrived)).toBe(arrived);
    expect(pushMoment(undefined, arrived)).toBe(arrived);
  });

  it('a chat line is kept without moving the room clock that followers measure the playhead from', async () => {
    const pushed = '2026-11-10T10:00:00.000Z';
    const fake = fakeDb({ rooms: [{ code: 'ABC234', host_token: 'host-secret', host_name: 'V', current: { id: 's1' }, queue: [], requests: [], position: 30, playing: true, updated_at: pushed, messages: [] }] });
    expect(await (await post({ action: 'say', code: 'ABC234', deviceId: 'g1', name: 'G', text: 'hello' })).json()).toEqual({ ok: true });
    const row = fake.rows('rooms')[0];
    expect(row.updated_at).toBe(pushed);
    expect(row.messages).toMatchObject([{ by: 'G', text: 'hello' }]);
  });

  it('a chat line keeps the id its sender gave it, once, and drops an id that is not one', async () => {
    const fake = fakeDb({ rooms: [{ code: 'ABC234', host_token: 'host-secret', host_name: 'V', current: null, queue: [], requests: [], position: 0, playing: false, updated_at: 'x', messages: [] }] });
    await post({ action: 'say', code: 'ABC234', deviceId: 'g1', name: 'G', text: 'hello', id: 'abc123def456' });
    // The same line again (a retry after a lost answer) is not kept twice.
    expect(await (await post({ action: 'say', code: 'ABC234', deviceId: 'g1', name: 'G', text: 'hello', id: 'abc123def456' })).json()).toEqual({ ok: true });
    await post({ action: 'say', code: 'ABC234', deviceId: 'g1', name: 'G', text: 'again', id: '<script>' });
    expect(fake.rows('rooms')[0].messages).toMatchObject([{ by: 'G', text: 'hello', id: 'abc123def456' }, { by: 'G', text: 'again' }]);
    expect((fake.rows('rooms')[0].messages as Array<{ id?: string }>)[1].id).toBeUndefined();
  });

  it('says where the live line is only when it has a Supabase Realtime address and a PUBLIC key', async () => {
    const url = 'wss://abcdefgh.supabase.co/realtime/v1';
    const key = 'sb_publishable_abc123';
    const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role }))}.sig`;
    expect(liveLine({ REALTIME_URL: url, REALTIME_KEY: key })).toEqual({ url, key });
    expect(liveLine({ REALTIME_URL: url, REALTIME_KEY: jwt('anon') })).toEqual({ url, key: jwt('anon') });
    // Never a key that can read the database, and never some other address.
    expect(liveLine({ REALTIME_URL: url, REALTIME_KEY: jwt('service_role') })).toBeNull();
    expect(liveLine({ REALTIME_URL: url, REALTIME_KEY: 'sb_secret_abc123' })).toBeNull();
    expect(liveLine({ REALTIME_URL: 'wss://evil.example/realtime/v1', REALTIME_KEY: key })).toBeNull();
    expect(liveLine({ REALTIME_URL: 'ws://abcdefgh.supabase.co/realtime/v1', REALTIME_KEY: key })).toBeNull();
    expect(liveLine({ REALTIME_URL: url })).toBeNull();
    expect(liveLine({})).toBeNull();

    fakeDb({ rooms: [{ code: 'ABC234', host_token: 'host-secret', host_name: 'V', current: null, queue: [], requests: [], position: 0, playing: false, updated_at: 'x' }] });
    const withLine = (await (await get('code=ABC234', { ...DB_ENV, REALTIME_URL: url, REALTIME_KEY: key })).json()) as { live?: unknown };
    expect(withLine.live).toEqual({ url, key });
    const without = (await (await get('code=ABC234')).json()) as { live?: unknown };
    expect(without.live).toBeUndefined();
    const made = (await (await post({ action: 'create', hostName: 'V' }, { ...DB_ENV, REALTIME_URL: url, REALTIME_KEY: key })).json()) as { live?: unknown };
    expect(made.live).toEqual({ url, key });
  });

  it('a guest request goes through room_request; a missing room is 404; reactions only from the allowed set', async () => {
    const fake = fakeDb();
    fake.answer('rpc/room_request', (c) => new Response(JSON.stringify((c.body as { p_code: string }).p_code === 'ABC234'), { headers: { 'content-type': 'application/json' } }));
    expect(await (await post({ action: 'request', code: 'ABC234', song: { id: 's5', title: 'Five' }, by: 'G' })).json()).toEqual({ ok: true });
    expect((await post({ action: 'request', code: 'ZZZ999', song: { id: 's5' } })).status).toBe(404);
    expect((await post({ action: 'request', code: 'ABC234', song: { title: 'no id' } })).status).toBe(400);
    expect((await post({ action: 'react', code: 'ABC234', deviceId: 'g1', emoji: '💀' })).status).toBe(400);
    expect(await (await post({ action: 'react', code: 'ABC234', deviceId: 'g1', emoji: REACTION_EMOJI[0], name: 'G' })).json()).toEqual({ ok: true });
    const member = fake.rows('room_members')[0];
    expect(member).toMatchObject({ room_code: 'ABC234', member_id: 'g1', reaction: REACTION_EMOJI[0] });
    expect(await (await post({ action: 'heartbeat', code: 'ABC234', deviceId: 'g1', name: 'G' })).json()).toEqual({ ok: true });
    expect(await (await post({ action: 'leave', code: 'ABC234', deviceId: 'g1' })).json()).toEqual({ ok: true });
    expect(fake.rows('room_members')).toHaveLength(0);
    expect((await post({ action: 'dance', code: 'ABC234' })).status).toBe(400);
  });
});

describe('/api/room as a jam (schema 22)', () => {
  const fresh = () => new Date().toISOString();
  const room = (extra: Record<string, unknown> = {}) => ({ code: 'ABC234', host_token: 'host-secret', host_name: 'V', current: { id: 's1' }, queue: [], requests: [], position: 0, playing: true, updated_at: 'x', messages: [], skip_votes: [], jam: {}, controls: [], ...extra });
  const members = () => [
    { room_code: 'ABC234', member_id: 'host-dev', name: 'V', last_seen: fresh(), reaction: null, reacted_at: null },
    { room_code: 'ABC234', member_id: 'g1', name: 'Asha', last_seen: fresh(), reaction: null, reacted_at: null },
  ];
  const ok = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

  it('a member is shown by a handle, never by device id, and learns its own', async () => {
    fakeDb({ rooms: [room()], room_members: members() });
    const h = await memberHandle('ABC234', 'g1');
    expect(h).toMatch(/^[0-9a-f]{12}$/);
    expect(h).not.toBe(await memberHandle('ZZZ999', 'g1'));
    const out = (await (await get('code=ABC234&member=g1')).json()) as { me: string; people: Array<{ h: string; name: string }>; controls?: unknown };
    expect(out.me).toBe(h);
    expect(out.people).toContainEqual({ h, name: 'Asha' });
    expect(JSON.stringify(out)).not.toContain('host-dev');
    // The guests' commands are for the host's app only.
    expect(out.controls).toBeUndefined();
  });

  it('the host push says whether guests may control playback and who the host is', async () => {
    const fake = fakeDb({ rooms: [room()], room_members: members() });
    await post({ action: 'update', code: 'ABC234', hostToken: 'host-secret', song: { id: 's1' }, position: 1, playing: true, guestControl: false, deviceId: 'host-dev' });
    expect(fake.rows('rooms')[0].jam).toEqual({ guestControl: false, host: await memberHandle('ABC234', 'host-dev') });
    const out = (await (await get('code=ABC234')).json()) as { room: { guestControl: boolean; hostH: string } };
    expect(out.room).toMatchObject({ guestControl: false, hostH: await memberHandle('ABC234', 'host-dev') });
  });

  it('a guest command goes through room_control with the sender’s handle; playback commands need guest control', async () => {
    const fake = fakeDb({ rooms: [room()], room_members: members() });
    const sent: unknown[] = [];
    fake.answer('rpc/room_control', (c) => {
      sent.push((c.body as { p_cmd: unknown }).p_cmd);
      return ok(true);
    });
    expect(await (await post({ action: 'control', code: 'ABC234', deviceId: 'g1', name: 'Asha', id: 'abcdef123', cmd: 'pause' })).json()).toEqual({ ok: true });
    expect(await (await post({ action: 'control', code: 'ABC234', deviceId: 'g1', name: 'Asha', id: 'abcdef124', cmd: 'add', song: { id: 's7', title: 'Seven', evil: 1 } })).json()).toEqual({ ok: true });
    const h = await memberHandle('ABC234', 'g1');
    expect(sent[0]).toEqual({ id: 'abcdef123', cmd: 'pause', h, by: 'Asha' });
    expect(sent[1]).toEqual({ id: 'abcdef124', cmd: 'add', h, by: 'Asha', song: { id: 's7', title: 'Seven', subtitle: '', image: '' } });
    expect((await post({ action: 'control', code: 'ABC234', deviceId: 'g1', id: 'abcdef125', cmd: 'shutdown' })).status).toBe(400);
    expect((await post({ action: 'control', code: 'ABC234', deviceId: 'g1', id: 'abcdef126', cmd: 'remove' })).status).toBe(400);
    expect((await post({ action: 'control', code: 'ZZZ999', deviceId: 'g1', id: 'abcdef127', cmd: 'play' })).status).toBe(404);
    // The host turned guest control off: adding still works, playing does not.
    fake.rows('rooms')[0].jam = { guestControl: false };
    expect((await post({ action: 'control', code: 'ABC234', deviceId: 'g1', id: 'abcdef128', cmd: 'next' })).status).toBe(403);
    expect((await post({ action: 'control', code: 'ABC234', deviceId: 'g1', id: 'abcdef129', cmd: 'add', song: { id: 's8' } })).status).toBe(200);
    // The host's poll carries them.
    fake.rows('rooms')[0].controls = sent;
    const host = (await (await get('code=ABC234&hostToken=host-secret')).json()) as { controls: unknown[] };
    expect(host.controls).toHaveLength(3);
  });

  it('the host removes someone: they are no longer shown, counted or heard, and are told', async () => {
    const fake = fakeDb({ rooms: [room({ jam: { host: await memberHandle('ABC234', 'host-dev') } })], room_members: members() });
    fake.answer('rpc/room_control', () => ok(true));
    const h = await memberHandle('ABC234', 'g1');
    expect((await post({ action: 'kick', code: 'ABC234', hostToken: 'wrong', who: h })).status).toBe(403);
    expect((await post({ action: 'kick', code: 'ABC234', hostToken: 'host-secret', who: 'not-a-handle' })).status).toBe(400);
    // The host cannot remove itself.
    expect((await post({ action: 'kick', code: 'ABC234', hostToken: 'host-secret', who: await memberHandle('ABC234', 'host-dev') })).status).toBe(400);
    expect(await (await post({ action: 'kick', code: 'ABC234', hostToken: 'host-secret', who: h })).json()).toEqual({ ok: true });
    expect((fake.rows('rooms')[0].jam as { removed: string[] }).removed).toEqual(['g1']);
    // A heartbeat after that brings the row back, but not the person.
    await post({ action: 'heartbeat', code: 'ABC234', deviceId: 'g1', name: 'Asha' });
    const out = (await (await get('code=ABC234&member=g1')).json()) as { removed?: boolean; memberCount: number; people: Array<{ name: string }> };
    expect(out.removed).toBe(true);
    expect(out.memberCount).toBe(1);
    expect(out.people.map((p) => p.name)).toEqual(['V']);
    expect((await post({ action: 'control', code: 'ABC234', deviceId: 'g1', id: 'abcdef130', cmd: 'play' })).status).toBe(403);
    expect((await post({ action: 'say', code: 'ABC234', deviceId: 'g1', name: 'Asha', text: 'hi' })).status).toBe(403);
  });

  it('a heartbeat says which app a member runs, and everyone sees it; junk is dropped', async () => {
    fakeDb({ rooms: [room()] });
    await post({ action: 'heartbeat', code: 'ABC234', deviceId: 'g1', name: 'Asha', app: '1.14.0', sync: 2 });
    await post({ action: 'heartbeat', code: 'ABC234', deviceId: 'g2', name: 'Old', app: '<b>', sync: 'x' });
    const out = (await (await get('code=ABC234')).json()) as { people: Array<{ name: string; app?: string; sync?: number }> };
    expect(out.people).toContainEqual(expect.objectContaining({ name: 'Asha', app: '1.14.0', sync: 2 }));
    const old = out.people.find((p) => p.name === 'Old');
    expect(old?.app).toBeUndefined();
    expect(old?.sync).toBeUndefined();
  });

  it('a queued song keeps the handle of the guest who added it, and nothing that is not one', async () => {
    const fake = fakeDb({ rooms: [room()] });
    const h = await memberHandle('ABC234', 'g1');
    await post({ action: 'update', code: 'ABC234', hostToken: 'host-secret', song: { id: 's1' }, position: 1, playing: true, queue: [{ song: { id: 'q1' }, by: 'Asha', h }, { song: { id: 'q2' }, by: 'X', h: 'g1' }] });
    expect(fake.rows('rooms')[0].queue).toEqual([{ song: { id: 'q1' }, by: 'Asha', h }, { song: { id: 'q2' }, by: 'X' }]);
  });
});

describe('/api/room vibe cam ICE servers (1.37)', () => {
  const room = () => ({ rooms: [{ code: 'CAM234', host_token: 'h', host_name: 'V', current: null, queue: [], requests: [], position: 0, playing: false, updated_at: new Date().toISOString() }] });

  it('answers Google STUN for a room that exists, and nothing for one that does not', async () => {
    const fake = fakeDb(room());
    const ok = await post({ action: 'ice', code: 'cam234' });
    expect(ok.status).toBe(200);
    const out = (await ok.json()) as { iceServers: Array<{ urls: string[]; username?: string }> };
    expect(out.iceServers).toEqual([{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]);
    expect(fake.other).toEqual([]);
    expect((await post({ action: 'ice', code: 'ZZZ999' })).status).toBe(404);
  });

  it('with our own TURN server, makes coturn REST credentials itself and fetches nothing', async () => {
    const fake = fakeDb(room());
    const env = { ...DB_ENV, TURN_URLS: 'turn:turn.example.org:3478?transport=udp, turns:turn.example.org:5349 javascript:alert(1)', TURN_SECRET: 'north' };
    const a = (await (await post({ action: 'ice', code: 'CAM234' }, env)).json()) as { iceServers: Array<{ urls: string[]; username?: string; credential?: string }> };
    expect(a.iceServers[0].urls.every((u) => u.startsWith('stun:stun') && u.includes('google'))).toBe(true);
    expect(a.iceServers[1].urls).toEqual(['turn:turn.example.org:3478?transport=udp', 'turns:turn.example.org:5349']);
    expect(a.iceServers[1].username).toMatch(/^\d+:vinax$/);
    expect(fake.other).toEqual([]);
    // The password is base64(HMAC-SHA1(secret, username)), as coturn checks it.
    const fixed = (await iceServers(env, 1_700_000_000_000)) as Array<{ username?: string; credential?: string }>;
    expect(fixed[1]).toMatchObject({ username: '1700021600:vinax', credential: 'IQ0ZJ6GnJbA+lLS49fMi2sE1XPk=' });
  });

  it('stays on STUN when the TURN server is half set up', async () => {
    expect(await iceServers({ TURN_URLS: 'turn:turn.example.org:3478' })).toEqual([{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]);
    expect(await iceServers({ TURN_URLS: 'https://nope', TURN_SECRET: 's' })).toHaveLength(1);
  });

  it('cleanIce keeps only stun/turn addresses and accepts the older single-object answer', () => {
    expect(cleanIce({ urls: 'turn:x.example:3478', username: 'a', credential: 'b' })).toEqual([{ urls: ['turn:x.example:3478'], username: 'a', credential: 'b' }]);
    expect(cleanIce([{ urls: ['https://evil'] }, null, 'x'])).toEqual([]);
  });
});
