/**
 * Listen Together, 2026-12-29: private and public rooms, photos that live as
 * long as the room, taking a line back, the lights and the party moments.
 */
import { mkdtemp, readdir, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileRoomPhotos } from '../../server/roomPhotos';
import { sweepRoomPhotos } from '../functions/_lib/jobs';
import { cleanJpeg, photoBytes, ROOM_PHOTOS_MAX, type RoomPhotos } from '../functions/_lib/roomPhotos';
import { memberHandle, onRequestGet, onRequestPost, PARTY_EMOJI, VIBES } from '../functions/api/room';
import { DB_ENV, fakeDb } from './helpers/fakeDb';

let dir = '';
let store: RoomPhotos;
let env: object;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vx-room-'));
  store = fileRoomPhotos(dir);
  env = { ...DB_ENV, ROOM_PHOTOS: store };
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

let ip = 0;
const post = (body: unknown, e: object = env) =>
  onRequestPost({ request: new Request('https://x.test/api/room', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.89.${(++ip / 250) | 0}.${ip % 250}` }, body: JSON.stringify(body) }), env: e });
const get = (qs: string, e: object = env) =>
  onRequestGet({ request: new Request(`https://x.test/api/room?${qs}`, { headers: { 'cf-connecting-ip': `10.90.1.${++ip % 250}` } }), env: e });

/** A JPEG as a phone's camera leaves it: JFIF, EXIF with a place, a comment, 640 × 480, the picture, and something after the end. */
const seg = (m: number, data: number[]): number[] => [0xff, m, ((data.length + 2) >> 8) & 255, (data.length + 2) & 255, ...data];
const words = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const jpeg = (w = 640, h = 480): Uint8Array => new Uint8Array([
  0xff, 0xd8, ...seg(0xe0, words('JFIF\0 0000000')), ...seg(0xe1, words('Exif\0\0GPS 17.41N 78.57E')), ...seg(0xfe, words('taken at home')),
  ...seg(0xdb, Array.from({ length: 65 }, () => 1)), ...seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]), ...seg(0xda, [1, 1, 0, 0, 63, 0]),
  1, 2, 3, 0xff, 0, 4, 5, 0xff, 0xd9, ...words('SECRET TRAILER'),
]);
const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
const text = (b: Uint8Array): string => String.fromCharCode(...b);

const room = (over: Record<string, unknown> = {}) => ({ code: 'ABC234', host_token: 'host-secret', host_name: 'Asha', current: { id: 's1', title: 'Orbit', subtitle: 'A' }, queue: [], requests: [], position: 0, playing: true, updated_at: new Date().toISOString(), messages: [], jam: {}, ...over });
const photo = (over: Record<string, unknown> = {}) => post({ action: 'photo', code: 'ABC234', deviceId: 'g1', name: 'Ravi', id: 'line00000001', data: b64(jpeg()), ...over });

describe('a photo is only the picture', () => {
  it('drops the place, the comment and anything after the end, and keeps the size', () => {
    const c = cleanJpeg(jpeg())!;
    expect([c.w, c.h]).toEqual([640, 480]);
    for (const s of ['GPS', 'Exif', 'home', 'SECRET']) expect(text(c.bytes)).not.toContain(s);
    expect(text(c.bytes)).toContain('JFIF');
    expect([...c.bytes.slice(-2)]).toEqual([0xff, 0xd9]);
  });
  it('refuses what is not a whole JPEG of a chat’s size', () => {
    expect(cleanJpeg(new TextEncoder().encode(`<svg onload="x">${' '.repeat(200)}`))).toBeNull();
    expect(cleanJpeg(jpeg().slice(0, 130))).toBeNull();
    expect(cleanJpeg(jpeg(9000, 480))).toBeNull();
    expect(photoBytes('not base64 !!')).toBeNull();
    expect(photoBytes('A'.repeat(3_000_000))).toBeNull();
  });
});

describe('photos in a room', () => {
  it('a photo goes into the chat and to whoever asks with the code and its id, never into a cache', async () => {
    const fake = fakeDb({ rooms: [room()] });
    const r = (await (await photo()).json()) as { ok: boolean; photo: { id: string; w: number; h: number } };
    expect(r).toEqual({ ok: true, photo: { id: expect.stringMatching(/^[0-9a-f]{24}$/), w: 640, h: 480 } });
    expect(fake.rows('rooms')[0].messages).toEqual([{ by: 'Ravi', text: '📷 Photo', at: expect.any(String), id: 'line00000001', h: await memberHandle('ABC234', 'g1'), m: 'g1', photo: r.photo }]);
    // Who sent it, as the server knows them, is told to nobody.
    const shown = (await (await get('code=ABC234')).json()) as { room: { messages: unknown[] } };
    expect(shown.room.messages).toEqual([{ by: 'Ravi', text: '📷 Photo', at: expect.any(String), id: 'line00000001', h: await memberHandle('ABC234', 'g1'), photo: r.photo }]);
    const pic = await get(`code=ABC234&photo=${r.photo.id}`);
    expect(pic.status).toBe(200);
    expect(pic.headers.get('content-type')).toBe('image/jpeg');
    expect(pic.headers.get('cache-control')).toContain('no-store');
    expect(text(new Uint8Array(await pic.arrayBuffer()))).not.toContain('GPS');
    expect((await get(`code=ZZZ999&photo=${r.photo.id}`)).status).toBe(404);
    expect((await get('code=ABC234&photo=..%2F..%2Fetc')).status).toBe(404);
    // A retry after a lost answer is the same photo.
    expect(await (await photo()).json()).toEqual({ ok: true, photo: r.photo });
    expect(await readdir(join(dir, 'ABC234'))).toHaveLength(1);
  });

  it('is off in a public room until the host turns it on, off without a store, and closed to someone removed', async () => {
    const fake = fakeDb({ rooms: [room({ jam: { isPublic: true } })] });
    expect((await photo()).status).toBe(403);
    await post({ action: 'update', code: 'ABC234', hostToken: 'host-secret', song: { id: 's1' }, photos: true });
    expect((await photo()).status).toBe(200);
    expect((await photo({ id: 'line00000002' }, )).status).toBe(200);
    expect((await post({ action: 'photo', code: 'ABC234', deviceId: 'g1', id: 'line00000003', data: b64(jpeg()) }, DB_ENV)).status).toBe(403);
    fake.rows('rooms')[0].jam = { removed: ['g1'] };
    expect((await photo({ id: 'line00000004' })).status).toBe(403);
    // Someone removed is told so and sees no more of the chat.
    const seen = (await (await get('code=ABC234&member=g1')).json()) as { removed: boolean; room: { messages: unknown[] } };
    expect(seen.removed).toBe(true);
    expect(seen.room.messages).toEqual([]);
  });

  it('ending the room deletes its photos at once', async () => {
    fakeDb({ rooms: [room()] });
    await photo();
    expect(await readdir(dir)).toEqual(['ABC234']);
    expect((await post({ action: 'end', code: 'ABC234', hostToken: 'wrong' })).status).toBe(403);
    expect(await readdir(dir)).toEqual(['ABC234']);
    await post({ action: 'end', code: 'ABC234', hostToken: 'host-secret' });
    expect(await readdir(dir)).toEqual([]);
  });

  it('a photo that arrives as the room ends is not left behind', async () => {
    const fake = fakeDb({ rooms: [room()] });
    fake.answer('rooms', (c) => new Response(JSON.stringify(c.method === 'GET' ? [room()] : []), { status: 200, headers: { 'content-type': 'application/json' } }));
    expect((await photo()).status).toBe(404);
    expect(await readdir(join(dir, 'ABC234'))).toEqual([]);
  });

  it('the hourly sweep deletes photos of rooms that are gone, and none when the database cannot be read', async () => {
    const pic = jpeg();
    await store.put('ABC234', 'a'.repeat(24), pic);
    await store.put('GONE22', 'b'.repeat(24), pic);
    const fake = fakeDb({ rooms: [room()] });
    fake.answer('rooms', () => new Response('{"message":"down"}', { status: 400 }));
    expect(await sweepRoomPhotos(env as never)).toMatch(/^failed/);
    expect((await readdir(dir)).sort()).toEqual(['ABC234', 'GONE22']);
    fakeDb({ rooms: [room()] });
    expect(await sweepRoomPhotos(env as never)).toBe(1);
    expect(await readdir(dir)).toEqual(['ABC234']);
    // And one that has been there for more than a day, whatever its room says.
    const old = new Date(Date.now() - 25 * 3_600_000);
    await utimes(join(dir, 'ABC234', `${'a'.repeat(24)}.jpg`), old, old);
    expect(await sweepRoomPhotos(env as never)).toBe(1);
  });

  it('keeps a bounded number, and stops when the disk’s share is full', async () => {
    const kept = Array.from({ length: ROOM_PHOTOS_MAX }, (_, i) => ({ by: 'A', text: 'p', at: 'x', id: `had${String(i).padStart(9, '0')}`, photo: { id: i.toString(16).padStart(24, '0'), w: 1, h: 1 } }));
    await store.put('ABC234', kept[0].photo.id, jpeg());
    const fake = fakeDb({ rooms: [room({ messages: kept })] });
    await photo();
    const now = fake.rows('rooms')[0].messages as typeof kept;
    expect(now).toHaveLength(ROOM_PHOTOS_MAX);
    expect(now[0].id).toBe(kept[1].id);
    await vi.waitFor(async () => expect(await store.get('ABC234', kept[0].photo.id)).toBeNull());
    expect((await photo({ id: 'line00000009' })).status).toBe(200);
    expect((await post({ action: 'photo', code: 'ABC234', deviceId: 'g1', id: 'line00000010', data: b64(jpeg()) }, { ...DB_ENV, ROOM_PHOTOS: fileRoomPhotos(dir, Date.now, 10) })).status).toBe(507);
  });

  it('its sender or the host can take it back, nobody else', async () => {
    const fake = fakeDb({ rooms: [room()] });
    const { photo: p } = (await (await photo()).json()) as { photo: { id: string } };
    expect((await post({ action: 'unsay', code: 'ABC234', deviceId: 'g2', id: 'line00000001' })).status).toBe(403);
    expect((await post({ action: 'unsay', code: 'ABC234', deviceId: 'g2', id: 'line00000001', hostToken: 'wrong' })).status).toBe(403);
    expect((await post({ action: 'unsay', code: 'ABC234', deviceId: 'g1', id: 'line00000001' })).status).toBe(200);
    expect(fake.rows('rooms')[0].messages).toEqual([]);
    expect(await store.get('ABC234', p.id)).toBeNull();
    await photo({ id: 'line00000002' });
    expect((await post({ action: 'unsay', code: 'ABC234', deviceId: 'h', id: 'line00000002', hostToken: 'host-secret' })).status).toBe(200);
    expect(fake.rows('rooms')[0].messages).toEqual([]);
  });
});

describe('private and public rooms', () => {
  it('a room is private unless its host says public, and only a public one with its host here is listed', async () => {
    const now = new Date().toISOString();
    fakeDb({
      rooms: [
        room({ code: 'PRIV22' }),
        room({ code: 'OPEN22', jam: { isPublic: true, vibe: 'neon' } }),
        room({ code: 'BUSY22', host_name: 'Ravi', jam: { isPublic: true } }),
        room({ code: 'AWAY22', jam: { isPublic: true }, updated_at: new Date(Date.now() - 600_000).toISOString() }),
      ],
      room_members: [{ room_code: 'BUSY22', member_id: 'a', last_seen: now }, { room_code: 'BUSY22', member_id: 'b', last_seen: now }],
    });
    const body = await (await get('public=1')).text();
    const { rooms } = JSON.parse(body) as { rooms: Array<Record<string, unknown>> };
    expect(rooms.map((r) => r.code)).toEqual(['BUSY22', 'OPEN22']);
    expect(rooms[0]).toEqual({ code: 'BUSY22', host: 'Ravi', song: { id: 's1', title: 'Orbit', subtitle: 'A', images: [] }, playing: true, listeners: 2, vibe: 'off' });
    expect(body).not.toContain('host-secret');
  });

  it('create keeps the choice, and the host changes it, the photos and the lights later', async () => {
    const fake = fakeDb();
    await post({ action: 'create', hostName: 'Asha', deviceId: 'h1' });
    await post({ action: 'create', hostName: 'Asha', deviceId: 'h1', isPublic: true });
    expect(fake.rows('rooms').map((r) => (r.jam as { isPublic?: boolean }).isPublic)).toEqual([undefined, true]);
    const { code, host_token } = fake.rows('rooms')[1] as { code: string; host_token: string };
    const poll = async () => ((await (await get(`code=${code}`)).json()) as { room: Record<string, unknown> }).room;
    expect(await poll()).toMatchObject({ isPublic: true, photos: false, vibe: 'off' });
    await post({ action: 'update', code, hostToken: host_token, isPublic: false, vibe: 'festival' });
    expect(await poll()).toMatchObject({ isPublic: false, photos: true, vibe: 'festival' });
    // A push that says nothing about them (or nonsense) changes none of them.
    await post({ action: 'update', code, hostToken: host_token, vibe: 'strobe', isPublic: 'yes' });
    expect(await poll()).toMatchObject({ isPublic: false, photos: true, vibe: 'festival' });
  });

  it('a party moment travels as a reaction; any other emoji does not', async () => {
    fakeDb({ rooms: [room()], room_members: [{ room_code: 'ABC234', member_id: 'g1', last_seen: new Date().toISOString() }] });
    for (const emoji of PARTY_EMOJI) expect((await post({ action: 'react', code: 'ABC234', deviceId: 'g1', emoji })).status).toBe(200);
    expect((await post({ action: 'react', code: 'ABC234', deviceId: 'g1', emoji: '🧨' })).status).toBe(400);
    expect(VIBES[0]).toBe('off');
  });
});
