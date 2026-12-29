/** Room reports and bans (schema 37): what a listener sends, what the owner sees and does, and what a banned person can still do. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileRoomPhotos } from '../../server/roomPhotos';
import type { RoomPhotos } from '../functions/_lib/roomPhotos';
import { forgetBans } from '../functions/_lib/roomSafety';
import * as reports from '../functions/api/admin/room-reports';
import * as live from '../functions/api/admin/live';
import { memberHandle, onRequestGet, onRequestPost } from '../functions/api/room';
import { DB_ENV, fakeDb, type FakeDb } from './helpers/fakeDb';

const ADMIN = { ADMIN_LOGIN_PASSWORD: 'owner-pass', AUTH_SECRET: 'auth-secret' };
const PIC = '0123456789abcdef01234567';
let dir = '';
let env: Record<string, unknown> & { ROOM_PHOTOS: RoomPhotos; REPORT_PHOTOS: RoomPhotos };
let fake: FakeDb;
let ip = 0;
const post = async (body: unknown) => {
  const r = await onRequestPost({ request: new Request('https://x.test/api/room', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.70.${(++ip / 250) | 0}.${ip % 250}` }, body: JSON.stringify(body) }), env });
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
const admin = async (route: { onRequestGet?: unknown; onRequestPost?: unknown }, path: string, body?: unknown) => {
  const h = (body ? route.onRequestPost : route.onRequestGet) as (c: unknown) => Promise<Response>;
  const r = await h({ request: new Request(`https://x.test${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-admin-token': 'owner-pass', 'cf-connecting-ip': `10.71.0.${++ip % 250}` }, ...(body ? { body: JSON.stringify(body) } : {}) }), env: { ...env, ...ADMIN } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, body: (await r.json()) as Record<string, any> };
};

beforeEach(async () => {
  forgetBans();
  dir = await mkdtemp(join(tmpdir(), 'vx-reports-'));
  env = { ...DB_ENV, DEVICE_ID_SECRET: 's', ROOM_PHOTOS: fileRoomPhotos(join(dir, 'rooms')), REPORT_PHOTOS: fileRoomPhotos(join(dir, 'reported')) };
  await env.ROOM_PHOTOS.put('ABC234', PIC, new Uint8Array([1, 2, 3]));
  const h = await memberHandle('ABC234', 'bad-one');
  fake = fakeDb({
    rooms: [{ code: 'ABC234', host_token: 't', host_name: 'Asha', current: null, queue: [], requests: [], position: 0, playing: true, updated_at: new Date().toISOString(), jam: { isPublic: true, host: await memberHandle('ABC234', 'host-1') }, messages: [
      { by: 'Mean', text: 'rude words', at: 'x', id: 'line-1', h, m: 'bad-one' }, { by: 'Mean', text: '📷 Photo', at: 'x', id: 'line-2', h, m: 'bad-one', photo: { id: PIC, w: 1, h: 1 } }, { by: 'Ravi', text: 'hi', at: 'x', id: 'line-3', m: 'good-1' },
    ] }],
    room_members: [{ room_code: 'ABC234', member_id: 'bad-one', name: 'Mean', last_seen: new Date().toISOString() }],
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});
const report = (over = {}) => post({ action: 'report', code: 'ABC234', deviceId: 'good-1', id: 'line-2', reason: 'photo', ...over });

describe('reporting', () => {
  it('keeps who, what and a copy of the photo; the reporter never learns the other id', async () => {
    expect(await report()).toEqual({ status: 200, body: { ok: true } });
    expect(fake.rows('room_reports')[0]).toMatchObject({ room_code: 'ABC234', room_public: true, reason: 'photo', about_member: 'bad-one', about_name: 'Mean', by_member: 'good-1', line: { id: 'line-2', photo: { id: PIC } } });
    await env.ROOM_PHOTOS.end('ABC234');
    expect((await admin(reports, '/api/admin/room-reports?photo=' + fake.rows('room_reports')[0].id)).body.photo).toBe('data:image/jpeg;base64,AQID');
  });
  it('a person can be reported from the list of people; not yourself, not someone who is not there', async () => {
    expect((await report({ id: undefined, who: await memberHandle('ABC234', 'bad-one'), reason: 'abuse' })).status).toBe(200);
    expect((await report({ deviceId: 'bad-one' })).status).toBe(400);
    expect((await report({ id: undefined, who: 'ffffffffffff' })).status).toBe(404);
    expect((await report({ reason: 'because' })).status).toBe(400);
  });
});

describe('the owner acts', () => {
  it('shows the report without any device id', async () => {
    await report();
    const r = await admin(reports, '/api/admin/room-reports');
    expect(r.body).toMatchObject({ open: 1, reports: [{ room: 'ABC234', reason: 'photo', live: true, about: { name: 'Mean', reports: 1 }, line: { photo: true } }], bans: [] });
    expect(JSON.stringify(r.body)).not.toContain('bad-one');
  });
  it('removing takes the reported photo and the person out of that room, and closes the report', async () => {
    await report();
    const id = fake.rows('room_reports')[0].id;
    expect((await admin(reports, '/api/admin/room-reports', { action: 'remove', id })).body).toMatchObject({ ok: true, closed: 1 });
    const room = fake.rows('rooms')[0] as { messages: Array<{ id: string }>; jam: { removed: string[] } };
    expect(room.messages.map((m) => m.id)).toEqual(['line-1', 'line-3']);
    expect(room.jam.removed).toEqual(['bad-one']);
    expect(await env.ROOM_PHOTOS.get('ABC234', PIC)).toBeNull();
    expect(await env.REPORT_PHOTOS.get('ABC234', PIC)).toBeNull();
    expect((await post({ action: 'say', code: 'ABC234', deviceId: 'bad-one', name: 'Mean', text: 'again' })).status).toBe(403);
  });
  it('a ban holds in every room until it is lifted, and takes everything they said', async () => {
    await report();
    await admin(reports, '/api/admin/room-reports', { action: 'ban', id: fake.rows('room_reports')[0].id, days: 30 });
    expect((fake.rows('rooms')[0] as { messages: Array<{ id: string }> }).messages.map((m) => m.id)).toEqual(['line-3']);
    expect(await post({ action: 'create', deviceId: 'bad-one', hostName: 'Mean' })).toEqual({ status: 403, body: { error: 'banned' } });
    expect((await post({ action: 'heartbeat', code: 'ZZZ999', deviceId: 'bad-one' })).status).toBe(403);
    const seen = (await (await onRequestGet({ request: new Request('https://x.test/api/room?code=ABC234&member=bad-one'), env })).json()) as { removed?: boolean; room: { messages: unknown[] } };
    expect(seen.removed).toBe(true);
    expect(seen.room.messages).toEqual([]);
    expect((await post({ action: 'heartbeat', code: 'ABC234', deviceId: 'good-1' })).status).toBe(200);
    const [ban] = (await admin(reports, '/api/admin/room-reports')).body.bans;
    expect(ban).toMatchObject({ name: 'Mean', until: expect.any(String) });
    await admin(reports, '/api/admin/room-reports', { action: 'unban', id: ban.id });
    expect((await post({ action: 'create', deviceId: 'bad-one', hostName: 'Mean' })).status).toBe(200);
  });
  it('banning a room’s own host ends the room and its photos', async () => {
    (fake.rows('rooms')[0].jam as Record<string, unknown>).host = await memberHandle('ABC234', 'bad-one');
    await report();
    await admin(reports, '/api/admin/room-reports', { action: 'ban', id: fake.rows('room_reports')[0].id });
    expect(fake.rows('rooms')).toEqual([]);
    expect(await env.ROOM_PHOTOS.codes()).toEqual([]);
  });
  it('ending a room from the console deletes its photos at once', async () => {
    await admin(live, '/api/admin/live', { action: 'end_room', code: 'ABC234' });
    expect(await env.ROOM_PHOTOS.codes()).toEqual([]);
  });
});
