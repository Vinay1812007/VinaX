/**
 * 1.35.7 — "My reports": a device reads back the Ideas & bugs messages it
 * sent, with their status and the team's replies, and nothing else.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as feedback from '../functions/api/feedback';
import * as status from '../functions/api/feedback-status';
import { latestReply, ownWords } from '../functions/api/feedback-status';
import { DB_ENV, fakeDb } from './helpers/fakeDb';

const ENV = { ...DB_ENV, DEVICE_ID_SECRET: 'device-secret-for-tests' };
let ip = 0;
const req = (path: string, body: unknown) =>
  new Request(`https://www.vinaxmusic.online${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.66.0.${++ip % 250}`, 'cf-ipcountry': 'IN' } });

afterEach(() => vi.unstubAllGlobals());

describe('/api/feedback-status', () => {
  it('returns only this device\'s messages, without the device details, with status and the latest reply', async () => {
    const fake = fakeDb();
    await feedback.onRequestPost({ request: req('/api/feedback', { type: 'bug', message: 'Song stops after a call [Android · VinaX 1.35 · /]', deviceId: 'install-uuid-0001' }), env: ENV });
    await feedback.onRequestPost({ request: req('/api/feedback', { type: 'idea', message: 'Someone else', deviceId: 'install-uuid-0002' }), env: ENV });
    const mine = fake.rows('feedback')[0];
    mine.status = 'resolved';
    mine.note = 'private: check logcat\nReplied by notification 2026-12-18: Fixed in 1.35.7, thanks!';
    mine.resolved_at = '2026-12-18T08:00:00Z';

    const res = await status.onRequestPost({ request: req('/api/feedback-status', { deviceId: 'install-uuid-0001' }), env: ENV });
    const { reports } = (await res.json()) as { reports: status.Report[] };
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ kind: 'bug', message: 'Song stops after a call', status: 'resolved', reply: { at: '2026-12-18', text: 'Fixed in 1.35.7, thanks!' } });
    expect(JSON.stringify(reports)).not.toContain('logcat');
  });

  it('a device that names no id gets an empty list; no database is 503; GET is 405', async () => {
    fakeDb();
    expect(await (await status.onRequestPost({ request: req('/api/feedback-status', {}), env: ENV })).json()).toEqual({ reports: [] });
    expect((await status.onRequestPost({ request: req('/api/feedback-status', { deviceId: 'install-uuid-0001' }), env: {} })).status).toBe(503);
    expect((await status.onRequestGet()).status).toBe(405);
  });

  it('helpers: own words and the newest reply line', () => {
    expect(ownWords('Lyrics lag [Mac · Chrome · VinaX V2 1.35 · 1680×962 · en-GB · /]')).toBe('Lyrics lag');
    expect(ownWords('A [bracket] in the middle')).toBe('A [bracket] in the middle');
    expect(latestReply(null)).toBeNull();
    expect(latestReply('just a note')).toBeNull();
    expect(latestReply('Replied by notification 2026-12-01: one\nReplied by notification 2026-12-02: two')).toEqual({ at: '2026-12-02', text: 'two' });
  });
});
